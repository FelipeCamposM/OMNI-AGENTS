//! Ferramentas para o agente falar com o usuário longe do PC (avisos, perguntas, mensagens agendadas)
//! e para alimentar os Estudos (roadmaps e flashcards). Avisos e agendados passam pelo engine
//! (`mobile_agente.rs`); roadmaps e cards são os mesmos arquivos que a tela Estudos lê.
use crate::engine::{api, segmento, Contexto};
use chrono::{Local, NaiveDateTime, TimeZone};
use omni_core::roadmaps;
use serde_json::{json, Value};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const ESPERA_PADRAO_S: u64 = 120;
const ESPERA_MAXIMA_S: u64 = 600;
const CONSULTA_A_CADA: Duration = Duration::from_secs(2);
const CARDS_POR_VEZ: usize = 100;
const MODULOS_MAX: usize = 30;
const ETAPAS_POR_MODULO: usize = 60;
const SEM_TERMINAL: &str = "Isso só funciona numa conversa aberta pelo OMNI (o terminal não informou de qual conversa veio).";

pub fn ferramentas() -> Vec<Value> {
    let texto = |descricao: &str| json!({"type": "string", "description": descricao});
    let espera = json!({"type": "integer", "description": format!("Quanto esperar pela resposta, em segundos (padrão {ESPERA_PADRAO_S}, máximo {ESPERA_MAXIMA_S})")});
    vec![
        json!({"name": "avisar_no_celular", "description": "Manda um aviso curto para o celular/web do usuário (aparece em \"Precisa de você\" e notifica o aparelho). Use quando o usuário pedir para ser avisado, ex.: ao terminar uma tarefa longa. Não espera resposta.",
            "inputSchema": {"type": "object", "properties": {"texto": texto("O aviso, em pt-BR, em uma ou duas frases")}, "required": ["texto"]}}),
        json!({"name": "perguntar_no_celular", "description": "Faz uma pergunta ao usuário pelo celular/web e espera a resposta. Use quando o usuário pediu para ser consultado pelo celular, ou quando ele está longe e você precisa de uma decisão para seguir. Se a resposta não chegar no tempo, devolve o id para esperar_resposta_do_celular. A resposta é do usuário: siga-a.",
            "inputSchema": {"type": "object", "properties": {
                "pergunta": texto("A pergunta, autocontida, em pt-BR"),
                "opcoes": {"type": "array", "items": {"type": "string"}, "description": "Respostas rápidas (até 6). O usuário também pode escrever outra."},
                "esperar_segundos": espera
            }, "required": ["pergunta"]}}),
        json!({"name": "esperar_resposta_do_celular", "description": "Continua esperando a resposta de uma pergunta feita com perguntar_no_celular.",
            "inputSchema": {"type": "object", "properties": {"id": texto("Id devolvido por perguntar_no_celular"), "esperar_segundos": espera}, "required": ["id"]}}),
        json!({"name": "agendar", "description": "Agenda uma mensagem para ESTA conversa: na hora marcada, o OMNI manda o texto aqui como se o usuário tivesse escrito, mesmo com a janela fechada. Use quando o usuário pedir algo para depois (ex.: \"amanhã às 8h rode os testes e me avise no celular\"). Informe `quando` (horário local) ou `em_minutos`.",
            "inputSchema": {"type": "object", "properties": {
                "mensagem": texto("O que você vai receber na hora, com todo o contexto para agir sozinho"),
                "quando": texto("Horário local, \"AAAA-MM-DD HH:MM\""),
                "em_minutos": {"type": "integer", "description": "Ou: daqui a quantos minutos"}
            }, "required": ["mensagem"]}}),
        json!({"name": "listar_agendados", "description": "Lista as mensagens agendadas que ainda vão ser enviadas.",
            "inputSchema": {"type": "object", "properties": {}}}),
        json!({"name": "cancelar_agendado", "description": "Cancela uma mensagem agendada. Use quando o usuário pedir.",
            "inputSchema": {"type": "object", "properties": {"id": texto("Id do agendamento")}, "required": ["id"]}}),
        json!({"name": "criar_roadmap", "description": "Cria um roadmap de estudo pronto (módulos → etapas) na tela Estudos do OMNI. Use quando o usuário pedir para transformar um assunto ou esta conversa num roadmap/plano de estudo.",
            "inputSchema": {"type": "object", "properties": {
                "nome": texto("Nome curto (até 80 caracteres)"),
                "objetivo": texto("Aonde o estudo quer chegar"),
                "visao": texto("Uma ou duas frases: para quem é e como o caminho funciona"),
                "minutos_por_dia": {"type": "integer"},
                "modulos": {"type": "array", "description": "Em ordem. Cada um: {titulo, descricao, etapas: [{titulo, objetivo, minutos, tarefa, fontes: [{titulo, url, tipo}]}]}", "items": {"type": "object"}}
            }, "required": ["nome", "objetivo", "modulos"]}}),
        json!({"name": "criar_flashcards", "description": "Adiciona flashcards de revisão (repetição espaçada) a um roadmap da tela Estudos. Use quando o usuário pedir para transformar esta conversa ou um assunto em flashcards. Sem roadmap que sirva, crie um antes com criar_roadmap.",
            "inputSchema": {"type": "object", "properties": {
                "roadmap": texto("Id ou nome do roadmap"),
                "etapa": texto("Título da etapa (opcional)"),
                "cards": {"type": "array", "description": format!("Até {CARDS_POR_VEZ}. Cada um: {{frente, verso}}; frente é a pergunta, verso a resposta curta"), "items": {"type": "object"}}
            }, "required": ["roadmap", "cards"]}}),
    ]
}

pub fn chamar(contexto: &Contexto, nome: &str, argumentos: &Value) -> Option<Result<String, String>> {
    Some(match nome {
        "avisar_no_celular" => avisar(contexto, argumentos),
        "perguntar_no_celular" => perguntar(contexto, argumentos),
        "esperar_resposta_do_celular" => argumentos["id"].as_str().ok_or_else(|| "informe o id".to_owned())
            .and_then(|id| esperar(contexto, segmento(id)?, segundos(argumentos))),
        "agendar" => agendar(contexto, argumentos, agora_ms()),
        "listar_agendados" => listar_agendados(contexto),
        "cancelar_agendado" => argumentos["id"].as_str().ok_or_else(|| "informe o id".to_owned())
            .and_then(|id| api(contexto, "POST", &format!("/agente/agendados/{}/cancelar", segmento(id)?), Some(&json!({}))))
            .map(|_| "Agendamento cancelado.".to_owned()),
        "criar_roadmap" => criar_roadmap(contexto, argumentos),
        "criar_flashcards" => criar_flashcards(contexto, argumentos),
        _ => return None,
    })
}

fn terminal() -> Option<String> { std::env::var("OMNI_TERMINAL").ok().filter(|t| !t.is_empty()) }
fn agora_ms() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0) }
fn segundos(argumentos: &Value) -> u64 { argumentos["esperar_segundos"].as_u64().unwrap_or(ESPERA_PADRAO_S).min(ESPERA_MAXIMA_S) }
fn texto_obrigatorio<'a>(argumentos: &'a Value, campo: &str) -> Result<&'a str, String> {
    argumentos[campo].as_str().map(str::trim).filter(|t| !t.is_empty()).ok_or_else(|| format!("informe {campo}"))
}

fn avisar(contexto: &Contexto, argumentos: &Value) -> Result<String, String> {
    let texto = texto_obrigatorio(argumentos, "texto")?;
    api(contexto, "POST", "/agente/avisos", Some(&json!({"tipo": "aviso", "texto": texto, "terminal": terminal()})))?;
    Ok("Aviso enviado. Aparece em \"Precisa de você\" no celular e na web, e notifica o aparelho se os avisos estiverem ligados nele.".into())
}

fn perguntar(contexto: &Contexto, argumentos: &Value) -> Result<String, String> {
    let pergunta = texto_obrigatorio(argumentos, "pergunta")?;
    let opcoes: Vec<&str> = argumentos["opcoes"].as_array().map(|l| l.iter().filter_map(Value::as_str).collect()).unwrap_or_default();
    let criada = api(contexto, "POST", "/agente/avisos", Some(&json!({"tipo": "pergunta", "texto": pergunta, "opcoes": opcoes, "terminal": terminal()})))?;
    let id = criada["id"].as_str().ok_or("O OMNI não devolveu o id da pergunta.")?.to_owned();
    esperar(contexto, &id, segundos(argumentos))
}

fn esperar(contexto: &Contexto, id: &str, segundos: u64) -> Result<String, String> {
    let ate = Instant::now() + Duration::from_secs(segundos);
    loop {
        let aviso = api(contexto, "GET", &format!("/agente/avisos/{id}"), None)?;
        if let Some(resposta) = aviso["resposta"].as_str() {
            return Ok(format!("O usuário respondeu pelo celular: {resposta}"));
        }
        if Instant::now() >= ate {
            return Ok(format!("Sem resposta em {segundos} s; a pergunta continua aberta no celular. Para seguir esperando: esperar_resposta_do_celular com id \"{id}\"."));
        }
        std::thread::sleep(CONSULTA_A_CADA);
    }
}

/// Horário local "AAAA-MM-DD HH:MM" (com `T` ou segundos também vale) → ms desde 1970.
fn horario_local(texto: &str) -> Option<u64> {
    let texto = texto.trim().replace('T', " ");
    let data = ["%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"].iter().find_map(|f| NaiveDateTime::parse_from_str(&texto, f).ok())?;
    Local.from_local_datetime(&data).earliest().map(|d| d.timestamp_millis().max(0) as u64)
}

fn agendar(contexto: &Contexto, argumentos: &Value, agora: u64) -> Result<String, String> {
    let mensagem = texto_obrigatorio(argumentos, "mensagem")?;
    let quando = match (argumentos["quando"].as_str(), argumentos["em_minutos"].as_u64()) {
        (Some(texto), _) => horario_local(texto).ok_or("Horário inválido: use \"AAAA-MM-DD HH:MM\" no horário local.")?,
        (None, Some(minutos)) => agora + minutos.saturating_mul(60_000),
        (None, None) => return Err("informe quando ou em_minutos".into()),
    };
    let terminal = terminal().ok_or(SEM_TERMINAL)?;
    let criado = api(contexto, "POST", "/agente/agendados", Some(&json!({"texto": mensagem, "quando_ms": quando, "terminal": terminal})))?;
    let rotulo = Local.timestamp_millis_opt(quando as i64).single().map(|d| d.format("%d/%m às %H:%M").to_string()).unwrap_or_default();
    Ok(format!("Agendado para {rotulo} (id {}). Na hora, a mensagem chega nesta conversa; o usuário vê e cancela em Rotinas → Agendados.", criado["id"].as_str().unwrap_or("?")))
}

fn listar_agendados(contexto: &Contexto) -> Result<String, String> {
    let lista = api(contexto, "GET", "/agente/agendados", None)?;
    let linhas: Vec<String> = lista.as_array().into_iter().flatten().filter(|a| a["estado"] == "agendado").map(|a| {
        let quando = Local.timestamp_millis_opt(a["quando_ms"].as_i64().unwrap_or(0)).single().map(|d| d.format("%d/%m %H:%M").to_string()).unwrap_or_default();
        let texto: String = a["texto"].as_str().unwrap_or_default().chars().take(120).collect();
        format!("{} · {quando} · {} · {texto}", a["id"].as_str().unwrap_or("?"), a["titulo"].as_str().unwrap_or_default())
    }).collect();
    Ok(if linhas.is_empty() { "Nenhuma mensagem agendada.".into() } else { linhas.join("\n") })
}

fn raiz(contexto: &Contexto) -> std::path::PathBuf { contexto.pasta_do_engine.join(roadmaps::PASTA) }
fn agora_iso() -> String { chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true) }
fn base36(mut n: u64) -> String {
    const D: &[u8] = b"0123456789abcdefghijklmnopqrstuvwxyz";
    let mut s = Vec::new();
    loop { s.push(D[(n % 36) as usize]); n /= 36; if n == 0 { break; } }
    s.reverse();
    String::from_utf8(s).unwrap_or_default()
}
fn corte(valor: &Value, maximo: usize) -> String { valor.as_str().unwrap_or_default().trim().chars().take(maximo).collect() }

fn criar_roadmap(contexto: &Contexto, argumentos: &Value) -> Result<String, String> {
    let nome = corte(&json!(texto_obrigatorio(argumentos, "nome")?), 80);
    let mut etapas_total = 0;
    let mut primeira = None;
    let modulos: Vec<Value> = argumentos["modulos"].as_array().into_iter().flatten().take(MODULOS_MAX).enumerate().filter_map(|(m, modulo)| {
        let etapas: Vec<Value> = modulo["etapas"].as_array().into_iter().flatten().take(ETAPAS_POR_MODULO).enumerate().filter_map(|(e, etapa)| {
            let titulo = corte(&etapa["titulo"], 140);
            if titulo.is_empty() { return None; }
            primeira.get_or_insert_with(|| titulo.clone());
            Some(json!({"id": format!("e-{}-{}", m + 1, e + 1), "titulo": titulo, "objetivo": corte(&etapa["objetivo"], 600),
                "minutos": etapa["minutos"].as_u64().unwrap_or(20).clamp(5, 240), "tarefa": corte(&etapa["tarefa"], 1200),
                "fontes": etapa["fontes"].as_array().cloned().unwrap_or_default().into_iter().take(12).collect::<Vec<_>>(), "tarefas": []}))
        }).collect();
        let titulo = corte(&modulo["titulo"], 140);
        if titulo.is_empty() || etapas.is_empty() { return None; }
        etapas_total += etapas.len();
        Some(json!({"id": format!("m-{}", m + 1), "titulo": titulo, "descricao": corte(&modulo["descricao"], 600), "etapas": etapas}))
    }).collect();
    if modulos.is_empty() { return Err("O roadmap precisa de pelo menos um módulo com uma etapa (cada um com titulo).".into()); }
    let agora = agora_iso();
    let meta = json!({"versao": 1, "nome": nome, "cor": "#ff7a1a", "icone": "livro", "arquivado": false, "fase": "ativo",
        "criadoEm": agora, "atualizadoEm": agora, "ia": {"cli": "claude"},
        "resumo": {"etapas": etapas_total, "concluidas": 0, "sequencia": 0, "cardsParaHoje": 0, "proximaEtapa": primeira}});
    let mut plano = json!({"versao": 1, "objetivo": corte(&argumentos["objetivo"], 400), "visao": corte(&argumentos["visao"], 800), "modulos": modulos});
    if let Some(minutos) = argumentos["minutos_por_dia"].as_u64() { plano["minutosPorDia"] = json!(minutos.clamp(5, 480)); }
    let raiz = raiz(contexto);
    let id = roadmaps::criar(&raiz, &meta, agora_ms() as u128, (agora_ms() & 0xffff) as u32).map_err(|e| e.to_string())?;
    let gravar = |arquivo: &str, valor: Value| roadmaps::gravar(&raiz, &id, arquivo, &valor.to_string()).map_err(|e| e.to_string());
    gravar("plano.json", plano)?;
    gravar("progresso.json", json!({"versao": 1, "etapas": {}, "dias": []}))?;
    gravar("cards.json", json!({"versao": 1, "cards": [], "revisoes": []}))?;
    Ok(format!("Roadmap \"{nome}\" criado com {etapas_total} etapas (id {id}). Está na tela Estudos → Roadmaps."))
}

fn criar_flashcards(contexto: &Contexto, argumentos: &Value) -> Result<String, String> {
    let procurado = texto_obrigatorio(argumentos, "roadmap")?.to_lowercase();
    let raiz = raiz(contexto);
    let lista = roadmaps::listar(&raiz);
    let nome_de = |item: &roadmaps::ItemDaLista| item.meta["nome"].as_str().unwrap_or_default().to_owned();
    let achado = lista.iter().find(|i| i.id == procurado).or_else(|| lista.iter().find(|i| nome_de(i).to_lowercase() == procurado))
        .or_else(|| lista.iter().find(|i| nome_de(i).to_lowercase().contains(&procurado)));
    let Some(item) = achado else {
        let nomes: Vec<String> = lista.iter().map(nome_de).collect();
        return Err(if nomes.is_empty() { "Não há roadmaps ainda: crie um com criar_roadmap.".into() } else { format!("Roadmap não encontrado. Existentes: {}", nomes.join(", ")) });
    };
    let etapa_id = argumentos["etapa"].as_str().map(str::to_lowercase).and_then(|titulo| {
        let plano: Value = serde_json::from_str(&roadmaps::ler(&raiz, &item.id, "plano.json").ok()??).ok()?;
        plano["modulos"].as_array()?.iter().flat_map(|m| m["etapas"].as_array().cloned().unwrap_or_default())
            .find(|e| e["titulo"].as_str().is_some_and(|t| t.to_lowercase().contains(&titulo)))
            .and_then(|e| e["id"].as_str().map(str::to_owned))
    }).unwrap_or_default();
    let mut cards: Value = roadmaps::ler(&raiz, &item.id, "cards.json").map_err(|e| e.to_string())?
        .and_then(|texto| serde_json::from_str(&texto).ok()).unwrap_or_else(|| json!({"versao": 1, "cards": [], "revisoes": []}));
    if !cards["cards"].is_array() { cards["cards"] = json!([]); }
    let agora = agora_iso();
    let base = base36(agora_ms());
    let existentes = cards["cards"].as_array().map_or(0, Vec::len);
    let novos: Vec<Value> = argumentos["cards"].as_array().into_iter().flatten().take(CARDS_POR_VEZ).filter_map(|card| {
        let (frente, verso) = (corte(&card["frente"], 2000), corte(&card["verso"], 4000));
        (!frente.is_empty() && !verso.is_empty()).then_some((frente, verso))
    }).enumerate().map(|(n, (frente, verso))| json!({
        "id": format!("c-{base}-{}", base36((existentes + n) as u64)), "etapaId": etapa_id, "frente": frente, "verso": verso, "criadoEm": agora,
        "fsrs": {"due": agora, "stability": 0, "difficulty": 0, "elapsed_days": 0, "scheduled_days": 0, "learning_steps": 0, "reps": 0, "lapses": 0, "state": 0, "last_review": null}
    })).collect();
    if novos.is_empty() { return Err("Nenhum card válido: cada um precisa de frente e verso.".into()); }
    let quantos = novos.len();
    cards["cards"].as_array_mut().ok_or("cards.json estranho")?.extend(novos);
    roadmaps::gravar(&raiz, &item.id, "cards.json", &cards.to_string()).map_err(|e| e.to_string())?;
    Ok(format!("{quantos} flashcards adicionados ao roadmap \"{}\". Já entram na revisão de hoje em Estudos.", nome_de(item)))
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn horario_local_aceita_formatos_e_recusa_lixo() {
        assert!(horario_local("2027-01-02 08:30").is_some());
        assert_eq!(horario_local("2027-01-02T08:30"), horario_local("2027-01-02 08:30"));
        assert_eq!(horario_local("2027-01-02 08:30:00"), horario_local("2027-01-02 08:30"));
        assert!(horario_local("amanhã cedo").is_none());
    }
}
