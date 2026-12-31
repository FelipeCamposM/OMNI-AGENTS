//! Servidor MCP (stdio): o que o usuário faz nas telas do OMNI, o agente também faz quando ele pede.
//! A base mora aqui; fluxos e histórico têm módulos próprios. As descrições ficam curtas e
//! pedem uso só quando o usuário mandar, para não gastar tokens em toda conversa.
use crate::{engine::{self, Contexto}, mcp_agente, mcp_fluxos, mcp_historico, sem_segredos, Base};
use serde_json::{json, Value};
use std::io::{BufRead, Write};

const RESULTADOS_PADRAO: u64 = 5;
const RESULTADOS_MAXIMOS: u64 = 20;

fn ferramentas() -> Value {
    let mut lista = ferramentas_da_base();
    lista.extend(mcp_historico::ferramentas());
    lista.extend(mcp_fluxos::ferramentas());
    lista.extend(mcp_agente::ferramentas());
    Value::Array(lista)
}

fn ferramentas_da_base() -> Vec<Value> {
    let lista = json!([
        {
            "name": "buscar_conhecimento",
            "description": "Busca por palavras-chave na base de conhecimento do usuário (arquivos e conversas importados). Use SOMENTE quando o usuário pedir para consultar a base. Retorna resumos curtos com id.",
            "inputSchema": {"type": "object", "properties": {
                "consulta": {"type": "string", "description": "Palavras-chave"},
                "limite": {"type": "integer", "description": "Máximo de resultados (padrão 5)"}
            }, "required": ["consulta"]}
        },
        {
            "name": "ler_trecho",
            "description": "Lê o trecho completo de um resultado de buscar_conhecimento.",
            "inputSchema": {"type": "object", "properties": {"id": {"type": "integer"}}, "required": ["id"]}
        },
        {
            "name": "criar_tarefa",
            "description": "Cria uma tarefa na lista de tarefas do usuário, a da barra superior do OMNI. Use quando o usuário pedir para criar ou anotar uma tarefa (ex.: \"crie uma tarefa disso que fizemos\"). Texto curto e autocontido, em pt-BR.",
            "inputSchema": {"type": "object", "properties": {
                "texto": {"type": "string", "description": "A tarefa, numa frase (até 2000 caracteres)"}
            }, "required": ["texto"]}
        }
    ]);
    lista.as_array().cloned().unwrap_or_default()
}

fn chamar(base: &Base, nome: &str, argumentos: &Value) -> Result<String, String> {
    match nome {
        "buscar_conhecimento" => {
            let consulta = argumentos["consulta"].as_str().ok_or("informe a consulta")?;
            let limite = argumentos["limite"].as_u64().unwrap_or(RESULTADOS_PADRAO).clamp(1, RESULTADOS_MAXIMOS) as usize;
            let resultados = base.buscar(consulta, limite)?;
            if resultados.is_empty() { return Ok("Nada encontrado na base.".into()); }
            Ok(resultados.iter().map(|item| format!("#{} [{} · {}] {}", item.id, item.fonte, item.titulo, item.resumo.replace('\n', " "))).collect::<Vec<_>>().join("\n"))
        }
        "ler_trecho" => {
            let id = argumentos["id"].as_i64().ok_or("informe o id")?;
            Ok(base.ler(id)?.unwrap_or_else(|| "Trecho não encontrado.".into()))
        }
        "criar_tarefa" => criar_tarefa(&Contexto::padrao(), argumentos),
        _ => {
            let contexto = Contexto::padrao();
            mcp_historico::chamar(base, &contexto, nome, argumentos)
                .or_else(|| mcp_fluxos::chamar(&contexto, nome, argumentos))
                .or_else(|| mcp_agente::chamar(&contexto, nome, argumentos))
                .unwrap_or_else(|| Err(format!("ferramenta desconhecida: {nome}")))
        }
    }
}

const TAREFA_MAX_CARACTERES: usize = 2000;

/// Lê a lista do engine, acrescenta no fim e grava: é a mesma lista que o app, a web e o celular mostram.
/// ponytail: ler+gravar sem trava; uma edição na tela no mesmo segundo pode sobrescrever. Rota de acrescentar no engine se acontecer.
pub fn criar_tarefa(contexto: &Contexto, argumentos: &Value) -> Result<String, String> {
    let texto = argumentos["texto"].as_str().map(str::trim).filter(|texto| !texto.is_empty()).ok_or("informe o texto da tarefa")?;
    let texto: String = texto.chars().take(TAREFA_MAX_CARACTERES).collect();
    let mut lista = engine::api(contexto, "GET", "/tarefas", None)?.as_array().cloned().unwrap_or_default();
    let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default();
    let id = format!("todo-{}-{:04x}", agora.as_millis(), agora.subsec_nanos() & 0xffff);
    lista.push(json!({"id": id, "texto": texto, "feita": false, "prazo": null}));
    engine::api(contexto, "POST", "/tarefas", Some(&Value::Array(lista)))?;
    Ok(format!("Tarefa criada na barra superior do OMNI: {texto}"))
}

/// Uma mensagem JSON-RPC → a resposta. Notificação (sem `id`) não tem resposta.
pub fn responder(base: &Base, mensagem: &Value) -> Option<Value> {
    let id = mensagem.get("id")?.clone();
    let resultado = match mensagem["method"].as_str().unwrap_or_default() {
        "initialize" => json!({
            "protocolVersion": mensagem["params"]["protocolVersion"].as_str().unwrap_or("2024-11-05"),
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "omni-rag", "version": env!("CARGO_PKG_VERSION")}
        }),
        "ping" => json!({}),
        "tools/list" => json!({"tools": ferramentas()}),
        "tools/call" => {
            let parametros = &mensagem["params"];
            let nome = parametros["name"].as_str().unwrap_or_default();
            let resultado = chamar(base, nome, &parametros["arguments"]);
            // Teste não grava no registro de verdade do usuário (`registrar` tem teste próprio).
            if !cfg!(test) { registrar(&Contexto::padrao(), nome, &resultado); }
            match resultado {
                Ok(texto) => json!({"content": [{"type": "text", "text": texto}]}),
                Err(erro) => json!({"content": [{"type": "text", "text": erro}], "isError": true}),
            }
        }
        metodo => return Some(json!({"jsonrpc": "2.0", "id": id, "error": {"code": -32601, "message": format!("método desconhecido: {metodo}")}})),
    };
    Some(json!({"jsonrpc": "2.0", "id": id, "result": resultado}))
}

const REGISTRO: &str = "agente-registro.jsonl";
const REGISTRO_MAX_BYTES: u64 = 1_000_000;
const REGISTRO_LINHAS_AO_PODAR: usize = 1000;
const DETALHE_MAX: usize = 200;

/// Uma linha por ferramenta chamada: a tela "Agente no OMNI" mostra a linha do tempo. Falhar em
/// gravar não derruba a ferramenta. Passou de 1 MB: fica só com as linhas mais recentes.
pub fn registrar(contexto: &Contexto, nome: &str, resultado: &Result<String, String>) {
    use std::io::Write as _;
    let arquivo = contexto.pasta_do_engine.join(REGISTRO);
    let texto = match resultado { Ok(t) | Err(t) => t };
    let detalhe: String = sem_segredos(texto).chars().take(DETALHE_MAX).collect();
    let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
    let linha = json!({"em_ms": agora, "ferramenta": nome, "ok": resultado.is_ok(), "detalhe": detalhe,
        "pasta": contexto.pasta_atual.as_ref().map(|p| p.to_string_lossy().into_owned())});
    if std::fs::metadata(&arquivo).is_ok_and(|m| m.len() > REGISTRO_MAX_BYTES) {
        let atual = std::fs::read_to_string(&arquivo).unwrap_or_default();
        let linhas: Vec<&str> = atual.lines().collect();
        let _ = std::fs::write(&arquivo, linhas[linhas.len().saturating_sub(REGISTRO_LINHAS_AO_PODAR)..].join("\n") + "\n");
    }
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&arquivo) { let _ = writeln!(f, "{linha}"); }
}

pub fn servir(base: &Base, entrada: impl BufRead, mut saida: impl Write) -> std::io::Result<()> {
    for linha in entrada.lines() {
        let linha = linha?;
        let Ok(mensagem) = serde_json::from_str::<Value>(&linha) else { continue };
        if let Some(resposta) = responder(base, &mensagem) {
            writeln!(saida, "{resposta}")?;
            saida.flush()?;
        }
    }
    Ok(())
}
