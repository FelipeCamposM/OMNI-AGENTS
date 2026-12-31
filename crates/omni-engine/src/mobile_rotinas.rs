//! Rotinas (`omni_core::rotinas`): o engine guarda, dispara na hora e acompanha cada execução até o
//! fim, com a janela fechada. Prompt, comando e fluxo rodam pelo executor de fluxos (agente sem
//! tela, na pasta do projeto); "conversa" manda a mensagem numa conversa aberta, como o agendar.
//!
//! O histórico (`rotinas-execucoes.json`) é o que o PC, a web e o celular leem para avisar que a
//! rotina começou e terminou: cada um compara com a última leitura, sem fila de eventos à parte.
use super::*;
use omni_core::rotinas::{self, Rotina};

const ROTINAS_MAX: usize = 200;
const EXECUCOES_MAX: usize = 500;
const RESUMO_MAX: usize = 4000;
/// Passou disso da hora marcada (PC desligado, OMNI fechado): não roda atrasado, registra como pulada.
const ATRASO_MAX_MS: u64 = 30 * 60_000;
/// Mensagem numa conversa: sem ver o agente trabalhar em tanto tempo, dá por entregue.
const CONVERSA_SEM_SINAL_MS: u64 = 10 * 60_000;

static TRAVA: Mutex<()> = Mutex::new(());
fn travar() -> std::sync::MutexGuard<'static, ()> { TRAVA.lock().unwrap_or_else(|e| e.into_inner()) }

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub(super) struct ExecucaoDeRotina {
    pub id: String,
    pub rotina_id: String,
    pub nome: String,
    #[serde(default)] pub cor: String,
    #[serde(default)] pub icone: String,
    pub tipo: String,
    pub inicio_ms: u64,
    #[serde(default)] pub fim_ms: Option<u64>,
    /// `rodando`, `concluido`, `falhou`, `cancelado` ou `pulada`.
    pub status: String,
    /// Execução do executor de fluxos (prompt, comando, fluxo).
    #[serde(default)] pub execucao: Option<String>,
    #[serde(default)] pub conversa: Option<String>,
    #[serde(default)] pub viu_trabalhando: bool,
    #[serde(default)] pub resumo: String,
    #[serde(default)] pub erro: Option<String>,
    #[serde(default)] pub manual: bool,
    #[serde(default)] pub avisar_inicio: bool,
    #[serde(default)] pub avisar_fim: bool,
}

pub(super) fn rotas() -> Router<Arc<EngineState>> {
    Router::new()
        .route("/rotinas", get(listar).post(salvar))
        .route("/rotinas/execucoes", get(execucoes))
        .route("/rotinas/execucoes/{id}/cancelar", post(cancelar))
        .route("/rotinas/{id}/apagar", post(apagar))
        .route("/rotinas/{id}/rodar", post(rodar_agora))
}

fn arquivo(state: &EngineState, nome: &str) -> PathBuf { state.state_file.with_file_name(nome) }
fn ler_rotinas(state: &EngineState) -> Vec<Rotina> { omni_protocol::read_json_or_default(&arquivo(state, "rotinas.json")) }
fn ler_execucoes(state: &EngineState) -> Vec<ExecucaoDeRotina> { omni_protocol::read_json_or_default(&arquivo(state, "rotinas-execucoes.json")) }
fn gravar<T: Serialize>(state: &EngineState, nome: &str, dados: &T) -> Result<(), ApiError> {
    omni_protocol::atomic_write_json(&arquivo(state, nome), dados).map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Não foi possível salvar"))
}
fn novo_id(prefixo: &str) -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEQUENCIA: AtomicU64 = AtomicU64::new(0);
    format!("{prefixo}-{}-{}", now_ms(), SEQUENCIA.fetch_add(1, Ordering::Relaxed))
}
fn guardar_execucao(lista: &mut Vec<ExecucaoDeRotina>, nova: ExecucaoDeRotina) {
    lista.push(nova);
    if lista.len() > EXECUCOES_MAX { let sobra = lista.len() - EXECUCOES_MAX; lista.drain(..sobra); }
}

async fn listar(State(state): State<Arc<EngineState>>) -> Json<Vec<Rotina>> { Json(ler_rotinas(&state)) }

async fn execucoes(State(state): State<Arc<EngineState>>) -> Json<Vec<ExecucaoDeRotina>> {
    let mut lista = ler_execucoes(&state);
    lista.reverse();
    Json(lista)
}

async fn salvar(State(state): State<Arc<EngineState>>, Json(mut rotina): Json<Rotina>) -> Result<Json<Rotina>, ApiError> {
    rotinas::validar(&rotina).map_err(|e| error(StatusCode::BAD_REQUEST, &e))?;
    let _trava = travar();
    let mut lista = ler_rotinas(&state);
    match lista.iter().position(|r| !rotina.id.is_empty() && r.id == rotina.id) {
        Some(i) => {
            // O que o engine conta não vem da tela.
            let antiga = &lista[i];
            (rotina.criado_ms, rotina.execucoes, rotina.ultima_ms) = (antiga.criado_ms, antiga.execucoes, antiga.ultima_ms);
            rotina.proxima_ms = rotinas::proxima_ms(&rotina, now_ms());
            lista[i] = rotina.clone();
        }
        None => {
            if lista.len() >= ROTINAS_MAX { return Err(error(StatusCode::CONFLICT, "Rotinas demais; apague alguma antes")); }
            (rotina.id, rotina.criado_ms, rotina.execucoes, rotina.ultima_ms) = (novo_id("rotina"), now_ms(), 0, None);
            rotina.proxima_ms = rotinas::proxima_ms(&rotina, now_ms());
            lista.push(rotina.clone());
        }
    }
    gravar(&state, "rotinas.json", &lista)?;
    Ok(Json(rotina))
}

async fn apagar(State(state): State<Arc<EngineState>>, RoutePath(id): RoutePath<String>) -> Result<Json<Value>, ApiError> {
    let _trava = travar();
    let mut lista = ler_rotinas(&state);
    let antes = lista.len();
    lista.retain(|r| r.id != id);
    if lista.len() == antes { return Err(error(StatusCode::NOT_FOUND, "Rotina não encontrada")); }
    gravar(&state, "rotinas.json", &lista)?;
    Ok(Json(json!({"ok": true})))
}

async fn rodar_agora(State(state): State<Arc<EngineState>>, RoutePath(id): RoutePath<String>) -> Result<Json<ExecucaoDeRotina>, ApiError> {
    tokio::task::spawn_blocking(move || {
        let _trava = travar();
        let rotina = ler_rotinas(&state).into_iter().find(|r| r.id == id).ok_or_else(|| error(StatusCode::NOT_FOUND, "Rotina não encontrada"))?;
        let mut lista = ler_execucoes(&state);
        if lista.iter().any(|e| e.rotina_id == id && e.status == "rodando") { return Err(error(StatusCode::CONFLICT, "Essa rotina já está rodando")); }
        let nova = disparar(&state, &rotina, true);
        avisar(&state, &nova);
        guardar_execucao(&mut lista, nova.clone());
        gravar(&state, "rotinas-execucoes.json", &lista)?;
        Ok(Json(nova))
    }).await.map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Falha ao rodar"))?
}

async fn cancelar(State(state): State<Arc<EngineState>>, RoutePath(id): RoutePath<String>) -> Result<Json<Value>, ApiError> {
    tokio::task::spawn_blocking(move || {
        let _trava = travar();
        let mut lista = ler_execucoes(&state);
        let item = lista.iter_mut().find(|e| e.id == id).ok_or_else(|| error(StatusCode::NOT_FOUND, "Execução não encontrada"))?;
        if item.status != "rodando" { return Err(error(StatusCode::CONFLICT, "Essa execução já terminou")); }
        if let Some(exec) = &item.execucao { let _ = crate::fluxos::cancelar(&state, exec); }
        (item.status, item.fim_ms) = ("cancelado".into(), Some(now_ms()));
        gravar(&state, "rotinas-execucoes.json", &lista)?;
        Ok(Json(json!({"ok": true})))
    }).await.map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Falha ao cancelar"))?
}

/// Um fluxo de uma etapa só para o prompt ou o comando da rotina, sempre na pasta do projeto.
fn fluxo_da_rotina(r: &Rotina) -> Result<omni_core::fluxos::Fluxo, String> {
    let (etapa, conexoes) = if r.acao.tipo == "comando" {
        (json!({"id":"comando","tipo":"comando","titulo":r.nome,"config":{"comando":r.acao.texto,"max_voltas":1}}),
         json!([{"de":"entrada","para":"comando"},{"de":"comando","para":"fim","saida":"sim"},{"de":"comando","para":"fim","saida":"esgotado"}]))
    } else {
        let agente = if r.acao.agente.trim().is_empty() { "dev" } else { r.acao.agente.trim() };
        (json!({"id":"agente","tipo":"agente","titulo":r.nome,"agente":agente,"config":{}}),
         json!([{"de":"entrada","para":"agente"},{"de":"agente","para":"fim"}]))
    };
    serde_json::from_value(json!({
        "id": "rotina", "nome": format!("Rotina · {}", r.nome), "na_pasta_do_projeto": true, "conexoes": conexoes,
        "nos": [{"id":"entrada","tipo":"entrada","titulo":"Entrada","config":{}}, etapa, {"id":"fim","tipo":"fim","titulo":"Fim","config":{}}],
    })).map_err(|e| e.to_string())
}

fn iniciar_acao(state: &Arc<EngineState>, r: &Rotina, chave: &str) -> Result<(Option<String>, Option<String>), String> {
    if r.acao.tipo == "conversa" {
        return match current(state, &r.acao.conversa) {
            Ok((_, Some(_))) => enfileirar_sozinho(state, &r.acao.conversa, chave, format!("(Rotina “{}” do OMNI) {}", r.nome, r.acao.texto))
                .map(|_| (None, Some(r.acao.conversa.clone()))).map_err(|e| e.to_string()),
            Ok((_, None)) => Err("A conversa estava fechada na hora marcada".into()),
            Err(_) => Err("A conversa foi apagada".into()),
        };
    }
    let projeto = known_projects(state).into_iter().find(|p| p.id == r.acao.projeto_id && !p.path.is_empty())
        .ok_or("Projeto não encontrado neste PC")?;
    let fluxo = if r.acao.tipo == "fluxo" {
        omni_core::fluxos::listar(omni_core::fluxos::pasta_global().as_deref(), Some(Path::new(&projeto.path)))
            .into_iter().find(|f| f.fluxo.id == r.acao.fluxo_id).map(|f| f.fluxo).ok_or("O fluxo da rotina não existe mais")?
    } else { fluxo_da_rotina(r)? };
    let entrada = if r.acao.texto.trim().is_empty() { r.nome.clone() } else { r.acao.texto.clone() };
    crate::fluxos::iniciar(state, fluxo, projeto.path, projeto.id, entrada).map(|e| (Some(e.id), None)).map_err(|e| e.to_string())
}

fn disparar(state: &Arc<EngineState>, r: &Rotina, manual: bool) -> ExecucaoDeRotina {
    let id = novo_id("rex");
    let mut nova = ExecucaoDeRotina { id: id.clone(), rotina_id: r.id.clone(), nome: r.nome.clone(), cor: r.cor.clone(), icone: r.icone.clone(),
        tipo: r.acao.tipo.clone(), inicio_ms: now_ms(), status: "rodando".into(), manual, avisar_inicio: r.avisar_inicio, avisar_fim: r.avisar_fim, ..Default::default() };
    if r.acao.tipo == "relatorio" {
        let texto = relatorio_do_dia(state, now_ms());
        if let Err(motivo) = super::agente_rotas::avisar(state, &texto, &r.nome) { nova.erro = Some(motivo); }
        (nova.status, nova.resumo, nova.fim_ms) = ("concluido".into(), cortar(&texto), Some(now_ms()));
        return nova;
    }
    match iniciar_acao(state, r, &id) {
        Ok((execucao, conversa)) => { nova.execucao = execucao; nova.conversa = conversa; }
        Err(motivo) => { nova.status = "falhou".into(); nova.erro = Some(motivo); nova.fim_ms = Some(now_ms()); }
    }
    nova
}

/// O que foi feito hoje, para ler no celular: commits de cada projeto, tarefas concluídas e conversas.
pub(super) fn relatorio_do_dia(state: &Arc<EngineState>, agora: u64) -> String {
    let Some((desde, desde_git, data)) = rotinas::inicio_do_dia(agora) else { return "Não consegui ler a data do PC.".into() };
    let projetos = known_projects(state);
    let nome_do_projeto = |id: &str| projetos.iter().find(|p| p.id == id).map(|p| p.name.clone()).unwrap_or_else(|| "Sem projeto".into());

    let mut commits: Vec<(String, Vec<String>)> = projetos.iter().filter(|p| !p.path.is_empty()).filter_map(|p| {
        let saida = crate::fluxos::git(&p.path, &["log", "--all", "--no-merges", &format!("--since={desde_git}"), "--pretty=format:%s"]).ok()?;
        let linhas: Vec<String> = saida.lines().map(str::trim).filter(|l| !l.is_empty()).map(str::to_owned).collect();
        (!linhas.is_empty()).then(|| (p.name.clone(), linhas))
    }).collect();
    commits.sort_by_key(|(_, l)| std::cmp::Reverse(l.len()));

    let tarefas: Vec<Value> = omni_protocol::read_json_or_default(&state.state_file.with_file_name("tarefas.json"));
    let feitas: Vec<String> = tarefas.iter().filter(|t| t["feita"] == true && t["feita_em"].as_u64().is_some_and(|ms| ms >= desde))
        .filter_map(|t| t["texto"].as_str().map(str::to_owned)).collect();

    let mut conversas: Vec<(String, Vec<String>)> = Vec::new();
    for c in summaries(state).into_iter().filter(|c| c["updated_at_ms"].as_u64().is_some_and(|ms| ms >= desde) && c["hidden"] != true) {
        let projeto = nome_do_projeto(c["project_id"].as_str().unwrap_or_default());
        let titulo = c["title"].as_str().unwrap_or("Sem título").to_owned();
        match conversas.iter_mut().find(|(p, _)| *p == projeto) { Some((_, l)) => l.push(titulo), None => conversas.push((projeto, vec![titulo])) }
    }

    let total_commits: usize = commits.iter().map(|(_, l)| l.len()).sum();
    let total_conversas: usize = conversas.iter().map(|(_, l)| l.len()).sum();
    let mut texto = format!("Relatório de {data}\n{total_conversas} conversas · {total_commits} commits · {} tarefas concluídas", feitas.len());
    if total_commits + total_conversas + feitas.len() == 0 { texto.push_str("\n\nNada registrado hoje."); return texto; }
    if !commits.is_empty() {
        texto.push_str("\n\nCOMMITS");
        for (projeto, linhas) in &commits {
            texto.push_str(&format!("\n{projeto} ({})", linhas.len()));
            for l in linhas.iter().take(8) { texto.push_str(&format!("\n• {l}")); }
            if linhas.len() > 8 { texto.push_str(&format!("\n• e mais {}", linhas.len() - 8)); }
        }
    }
    if !feitas.is_empty() {
        texto.push_str("\n\nTAREFAS CONCLUÍDAS");
        for t in feitas.iter().take(15) { texto.push_str(&format!("\n• {t}")); }
    }
    if !conversas.is_empty() {
        texto.push_str("\n\nCONVERSAS");
        for (projeto, titulos) in &conversas {
            let mais = titulos.len().saturating_sub(6);
            texto.push_str(&format!("\n{projeto}: {}{}", titulos.iter().take(6).cloned().collect::<Vec<_>>().join("; "), if mais > 0 { format!(" (e mais {mais})") } else { String::new() }));
        }
    }
    texto
}

/// Push do começo e do fim (as páginas abertas avisam sozinhas com a mesma `tag`).
fn avisar(state: &Arc<EngineState>, e: &ExecucaoDeRotina) {
    use super::push::{enviar, Tipo};
    match e.status.as_str() {
        "rodando" if e.avisar_inicio => enviar(state, Tipo::Geral, &format!("Rotina iniciada: {}", e.nome),
            if e.manual { "Rodando agora, a seu pedido." } else { "Rodando no horário marcado." }, &format!("{}-inicio", e.id), None),
        "concluido" | "falhou" if e.avisar_fim => {
            let corpo: String = [e.resumo.as_str(), e.erro.as_deref().unwrap_or("")].into_iter().find(|t| !t.is_empty()).unwrap_or("").chars().take(180).collect();
            let (titulo, padrao) = if e.status == "concluido" { ("Rotina concluída", "Terminou sem erro.") } else { ("Rotina falhou", "Veja o histórico em Rotinas.") };
            enviar(state, Tipo::Geral, &format!("{titulo}: {}", e.nome), if corpo.is_empty() { padrao } else { &corpo }, &format!("{}-fim", e.id), None);
        }
        _ => {}
    }
}

fn cortar(texto: &str) -> String {
    if texto.chars().count() <= RESUMO_MAX { return texto.trim().to_owned(); }
    format!("{}…", texto.chars().take(RESUMO_MAX).collect::<String>().trim())
}

/// Execução do executor terminou? Devolve (status, resumo, erro).
fn fim_da_execucao(e: &crate::fluxos::Execucao) -> Option<(String, String, Option<String>)> {
    let saida = |no: &str| e.nos.get(no).map(|n| n.saida.clone()).unwrap_or_default();
    match e.status.as_str() {
        "concluido" => {
            // O comando que falhou vai por "esgotado" até o Fim: o fluxo termina, a rotina não deu certo.
            if e.nos.get("comando").is_some_and(|n| n.voltas > 0) { return Some(("falhou".into(), cortar(&saida("comando")), Some("O comando terminou com erro".into()))); }
            let resumo = [saida("fim"), saida("agente"), saida("comando")].into_iter().find(|s| !s.trim().is_empty()).unwrap_or_default();
            Some(("concluido".into(), cortar(&resumo), None))
        }
        "falhou" => Some(("falhou".into(), String::new(), e.erro.clone())),
        "cancelado" => Some(("cancelado".into(), String::new(), None)),
        _ => None,
    }
}

fn trabalhando(state: &EngineState, conversa: &str) -> Option<bool> {
    let sessoes = state.sessions.lock().ok()?;
    sessoes.values().find_map(|entrada| match entrada {
        SessionEntry::Live(s) => s.meta.lock().ok().filter(|m| m.conversation_id.as_deref() == Some(conversa)).map(|m| m.state == SessionState::Working),
        _ => None,
    })
}

/// Um passo do relógio (o laço do agente chama a cada 15 s): dispara o que venceu e fecha o que terminou.
pub(super) fn passo(state: &Arc<EngineState>, agora: u64) {
    let _trava = travar();
    let mut lista = ler_rotinas(state);
    let mut historico = ler_execucoes(state);
    let (mut mudou_rotinas, mut mudou_historico) = (false, false);

    for r in lista.iter_mut() {
        let Some(hora) = r.proxima_ms.filter(|h| *h <= agora) else { continue };
        let ocupada = historico.iter().any(|e| e.rotina_id == r.id && e.status == "rodando");
        let pulada = |motivo: &str| ExecucaoDeRotina { id: novo_id("rex"), rotina_id: r.id.clone(), nome: r.nome.clone(), cor: r.cor.clone(),
            icone: r.icone.clone(), tipo: r.acao.tipo.clone(), inicio_ms: hora, fim_ms: Some(agora), status: "pulada".into(), erro: Some(motivo.into()), ..Default::default() };
        let nova = if agora > hora + ATRASO_MAX_MS { pulada("O PC estava desligado ou o OMNI fechado na hora marcada") }
            else if ocupada { pulada("A execução anterior ainda estava rodando") }
            else { r.execucoes += 1; r.ultima_ms = Some(agora); disparar(state, r, false) };
        avisar(state, &nova);
        guardar_execucao(&mut historico, nova);
        r.proxima_ms = rotinas::proxima_ms(r, agora);
        (mudou_rotinas, mudou_historico) = (true, true);
    }

    for e in historico.iter_mut().filter(|e| e.status == "rodando") {
        if let Some(exec) = &e.execucao {
            let Some((status, resumo, erro)) = crate::fluxos::obter(exec).as_ref().and_then(fim_da_execucao) else { continue };
            (e.status, e.resumo, e.erro, e.fim_ms) = (status, resumo, erro, Some(agora));
            avisar(state, e);
            mudou_historico = true;
        } else if let Some(conversa) = e.conversa.clone() {
            match trabalhando(state, &conversa) {
                Some(true) if !e.viu_trabalhando => { e.viu_trabalhando = true; mudou_historico = true; }
                Some(true) => {}
                // ponytail: "terminou" = o agente parou depois de ter trabalhado; turno que a CLI nem começou
                // vira entregue depois de CONVERSA_SEM_SINAL_MS. Ler o fim do turno no transcript, se enganar.
                Some(false) if e.viu_trabalhando || agora > e.inicio_ms + CONVERSA_SEM_SINAL_MS => {
                    (e.status, e.fim_ms) = ("concluido".into(), Some(agora));
                    avisar(state, e);
                    mudou_historico = true;
                }
                Some(false) => {}
                None => { (e.status, e.fim_ms, e.erro) = ("falhou".into(), Some(agora), Some("A conversa fechou antes de terminar".into())); mudou_historico = true; }
            }
        }
    }
    if mudou_rotinas { let _ = gravar(state, "rotinas.json", &lista); }
    if mudou_historico { let _ = gravar(state, "rotinas-execucoes.json", &historico); }
}
