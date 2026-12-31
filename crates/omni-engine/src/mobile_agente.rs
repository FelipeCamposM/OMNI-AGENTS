//! O que o agente faz no OMNI pelo MCP (`omni-rag`) e que precisa do engine vivo:
//!
//! - **Avisos e perguntas no celular**: o agente manda; a web e o celular mostram em "Precisa de você"
//!   e o aparelho notifica. A resposta volta para o agente, que fica esperando por ela.
//! - **Mensagens agendadas**: na hora marcada, o texto entra na mesma conversa que agendou (a fila da
//!   CLI, como o "continue" do `automatico`). Vale com a janela fechada: o engine é que segura a conversa.
//! - **Registro**: cada ferramenta que o agente chamou, gravada pelo próprio `omni-rag` em
//!   `agente-registro.jsonl`; aqui só se lê para a tela.
//!
//! O agente se identifica pela variável `OMNI_TERMINAL`, que o engine põe no terminal da conversa.
use super::*;
use std::time::Duration;

const AVISOS_MAX: usize = 100;
const AGENDADOS_MAX: usize = 200;
const TEXTO_MAX: usize = 2000;
const OPCAO_MAX: usize = 120;
const OPCOES_MAX: usize = 6;
const REGISTRO_NA_TELA: usize = 300;
/// Agendar para daqui a mais que isso é engano (ou texto hostil enchendo a fila).
const AGENDAR_ATE_MS: u64 = 31 * 24 * 3_600_000;
/// Conversa ocupada ou fechada na hora marcada: tenta de novo até isso, depois desiste e avisa.
const TENTAR_ATE_MS: u64 = 30 * 60_000;
const RITMO: Duration = Duration::from_secs(15);
const PREFIXO_AGENDADO: &str = "(Mensagem agendada pelo OMNI)";

/// Uma trava para os três arquivos: ler, mudar e gravar sem uma escrita apagar a outra.
static TRAVA: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct Aviso {
    id: String,
    /// `aviso` (só informa) ou `pergunta` (espera resposta).
    tipo: String,
    texto: String,
    #[serde(default)]
    opcoes: Vec<String>,
    criado_ms: u64,
    #[serde(default)]
    origem: Option<String>,
    #[serde(default)]
    resposta: Option<String>,
    #[serde(default)]
    respondido_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct Agendado {
    id: String,
    conversa: String,
    titulo: String,
    texto: String,
    quando_ms: u64,
    criado_ms: u64,
    /// `agendado` → `enviado` | `falhou` | `cancelado`.
    estado: String,
    #[serde(default)]
    erro: Option<String>,
    #[serde(default)]
    enviado_ms: Option<u64>,
}

pub(super) fn rotas() -> Router<Arc<EngineState>> {
    Router::new()
        .route("/agente/avisos", get(avisos_ler).post(avisos_criar))
        .route("/agente/avisos/{id}", get(aviso_ler))
        .route("/agente/avisos/{id}/responder", post(aviso_responder))
        .route("/agente/agendados", get(agendados_ler).post(agendados_criar))
        .route("/agente/agendados/{id}/cancelar", post(agendado_cancelar))
        .route("/agente/registro", get(registro_ler))
}

fn arquivo(state: &EngineState, nome: &str) -> std::path::PathBuf { state.state_file.with_file_name(nome) }
fn ler_avisos(state: &EngineState) -> Vec<Aviso> { omni_protocol::read_json_or_default(&arquivo(state, "agente-avisos.json")) }
fn ler_agendados(state: &EngineState) -> Vec<Agendado> { omni_protocol::read_json_or_default(&arquivo(state, "agente-agendados.json")) }

fn gravar<T: Serialize>(state: &EngineState, nome: &str, dados: &T) -> Result<(), ApiError> {
    omni_protocol::atomic_write_json(&arquivo(state, nome), dados).map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Não foi possível salvar"))
}

fn travar() -> std::sync::MutexGuard<'static, ()> { TRAVA.lock().unwrap_or_else(|envenenada| envenenada.into_inner()) }

fn novo_id(prefixo: &str) -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEQUENCIA: AtomicU64 = AtomicU64::new(0);
    format!("{prefixo}-{}-{}", now_ms(), SEQUENCIA.fetch_add(1, Ordering::Relaxed))
}

fn texto_valido(texto: &str, maximo: usize) -> Result<String, ApiError> {
    let texto = texto.trim();
    if texto.is_empty() || texto.chars().count() > maximo { return Err(error(StatusCode::BAD_REQUEST, "Texto vazio ou longo demais")); }
    Ok(texto.to_owned())
}

/// Conversa ligada ao terminal que o agente informou: `(id, título)`.
fn conversa_do_terminal(state: &EngineState, terminal: &str) -> Option<(String, String)> {
    let conversa = {
        let sessoes = state.sessions.lock().ok()?;
        let SessionEntry::Live(sessao) = sessoes.get(terminal)? else { return None };
        let meta = sessao.meta.lock().ok()?;
        meta.conversation_id.clone()?
    };
    let titulo = omni_core::conversations::read_index(state.state_file.parent()?).into_iter()
        .find(|c| c.id == conversa).map(|c| c.title).unwrap_or_default();
    Some((conversa, titulo))
}

#[derive(Deserialize)]
struct NovoAviso {
    #[serde(default)]
    tipo: String,
    texto: String,
    #[serde(default)]
    opcoes: Vec<String>,
    #[serde(default)]
    terminal: Option<String>,
}

async fn avisos_ler(State(state): State<Arc<EngineState>>) -> Json<Vec<Aviso>> {
    let mut lista = ler_avisos(&state);
    lista.reverse();
    Json(lista)
}

async fn aviso_ler(State(state): State<Arc<EngineState>>, RoutePath(id): RoutePath<String>) -> Result<Json<Aviso>, ApiError> {
    ler_avisos(&state).into_iter().find(|a| a.id == id).map(Json).ok_or_else(|| error(StatusCode::NOT_FOUND, "Aviso não encontrado"))
}

async fn avisos_criar(State(state): State<Arc<EngineState>>, Json(corpo): Json<NovoAviso>) -> Result<Json<Aviso>, ApiError> {
    let tipo = if corpo.tipo == "pergunta" { "pergunta" } else { "aviso" };
    let texto = texto_valido(&corpo.texto, TEXTO_MAX)?;
    let opcoes = corpo.opcoes.iter().map(|o| o.trim()).filter(|o| !o.is_empty()).take(OPCOES_MAX)
        .map(|o| o.chars().take(OPCAO_MAX).collect()).collect();
    let origem = corpo.terminal.as_deref().and_then(|t| conversa_do_terminal(&state, t)).map(|(_, titulo)| titulo).filter(|t| !t.is_empty());
    guardar_aviso(&state, Aviso { id: novo_id("aviso"), tipo: tipo.into(), texto, opcoes, criado_ms: now_ms(), origem, resposta: None, respondido_ms: None }).map(Json)
}

fn guardar_aviso(state: &Arc<EngineState>, aviso: Aviso) -> Result<Aviso, ApiError> {
    let _trava = travar();
    let mut lista = ler_avisos(state);
    lista.push(aviso.clone());
    let excesso = lista.len().saturating_sub(AVISOS_MAX);
    lista.drain(..excesso);
    gravar(state, "agente-avisos.json", &lista)?;
    let titulo = match (aviso.tipo.as_str(), aviso.origem.as_deref()) {
        ("pergunta", _) => "O agente quer saber".to_owned(),
        (_, Some(origem)) => origem.to_owned(),
        _ => "Aviso do agente".to_owned(),
    };
    super::push::enviar(state, super::push::Tipo::Geral, &titulo, &aviso.texto, &aviso.id, None);
    Ok(aviso)
}

/// Aviso que o próprio OMNI manda (relatório do dia de uma rotina): aparece no celular como os do agente.
pub(super) fn avisar(state: &Arc<EngineState>, texto: &str, origem: &str) -> Result<(), String> {
    let texto: String = texto.chars().take(TEXTO_MAX).collect();
    guardar_aviso(state, Aviso { id: novo_id("aviso"), tipo: "aviso".into(), texto, opcoes: vec![], criado_ms: now_ms(), origem: Some(origem.into()), resposta: None, respondido_ms: None })
        .map(|_| ()).map_err(|(_, Json(corpo))| corpo["error"].as_str().unwrap_or("Não foi possível avisar").to_owned())
}

#[derive(Deserialize)]
struct Resposta {
    #[serde(default)]
    resposta: String,
}

/// Pergunta: grava a resposta. Aviso: marca como visto (a resposta fica "ok").
async fn aviso_responder(State(state): State<Arc<EngineState>>, RoutePath(id): RoutePath<String>, Json(corpo): Json<Resposta>) -> Result<Json<Aviso>, ApiError> {
    let _trava = travar();
    let mut lista = ler_avisos(&state);
    let aviso = lista.iter_mut().find(|a| a.id == id).ok_or_else(|| error(StatusCode::NOT_FOUND, "Aviso não encontrado"))?;
    if aviso.resposta.is_some() { return Err(error(StatusCode::CONFLICT, "Já respondido")); }
    aviso.resposta = Some(if aviso.tipo == "pergunta" { texto_valido(&corpo.resposta, TEXTO_MAX)? } else { "ok".into() });
    aviso.respondido_ms = Some(now_ms());
    let aviso = aviso.clone();
    gravar(&state, "agente-avisos.json", &lista)?;
    Ok(Json(aviso))
}

#[derive(Deserialize)]
struct NovoAgendado { texto: String, quando_ms: u64, #[serde(default)] terminal: String }

async fn agendados_ler(State(state): State<Arc<EngineState>>) -> Json<Vec<Agendado>> {
    let mut lista = ler_agendados(&state);
    lista.sort_by_key(|a| std::cmp::Reverse(a.quando_ms));
    Json(lista)
}

async fn agendados_criar(State(state): State<Arc<EngineState>>, Json(corpo): Json<NovoAgendado>) -> Result<Json<Agendado>, ApiError> {
    let texto = texto_valido(&corpo.texto, TEXTO_MAX)?;
    let agora = now_ms();
    if corpo.quando_ms <= agora || corpo.quando_ms > agora + AGENDAR_ATE_MS {
        return Err(error(StatusCode::BAD_REQUEST, "Horário precisa ser no futuro e em até 31 dias"));
    }
    let (conversa, titulo) = conversa_do_terminal(&state, &corpo.terminal)
        .ok_or_else(|| error(StatusCode::NOT_FOUND, "Não achei a conversa deste agente: agendar só funciona numa conversa aberta pelo OMNI"))?;
    let agendado = Agendado { id: novo_id("agendado"), conversa, titulo, texto, quando_ms: corpo.quando_ms, criado_ms: agora,
        estado: "agendado".into(), erro: None, enviado_ms: None };
    let _trava = travar();
    let mut lista = ler_agendados(&state);
    if lista.iter().filter(|a| a.estado == "agendado").count() >= AGENDADOS_MAX {
        return Err(error(StatusCode::TOO_MANY_REQUESTS, "Agendamentos demais; cancele algum"));
    }
    lista.push(agendado.clone());
    // Guarda o histórico recente: os terminados mais antigos saem primeiro.
    while lista.len() > AGENDADOS_MAX * 2 {
        let Some(i) = lista.iter().position(|a| a.estado != "agendado") else { break };
        lista.remove(i);
    }
    gravar(&state, "agente-agendados.json", &lista)?;
    Ok(Json(agendado))
}

async fn agendado_cancelar(State(state): State<Arc<EngineState>>, RoutePath(id): RoutePath<String>) -> Result<Json<Agendado>, ApiError> {
    let _trava = travar();
    let mut lista = ler_agendados(&state);
    let item = lista.iter_mut().find(|a| a.id == id).ok_or_else(|| error(StatusCode::NOT_FOUND, "Agendamento não encontrado"))?;
    if item.estado != "agendado" { return Err(error(StatusCode::CONFLICT, "Esse agendamento já terminou")); }
    item.estado = "cancelado".into();
    let item = item.clone();
    gravar(&state, "agente-agendados.json", &lista)?;
    Ok(Json(item))
}

/// Mais recentes primeiro. Linha estragada (gravação cortada no meio) é pulada.
async fn registro_ler(State(state): State<Arc<EngineState>>) -> Json<Vec<Value>> {
    let texto = fs::read_to_string(arquivo(&state, "agente-registro.jsonl")).unwrap_or_default();
    Json(texto.lines().rev().filter_map(|linha| serde_json::from_str(linha).ok()).take(REGISTRO_NA_TELA).collect())
}

pub(super) fn iniciar(state: Arc<EngineState>) {
    let atencao = state.clone();
    std::thread::spawn(move || {
        let mut vistos = None;
        loop { std::thread::sleep(Duration::from_secs(3)); super::push::olhar_atencao(&atencao, &mut vistos); }
    });
    std::thread::spawn(move || loop {
        std::thread::sleep(RITMO);
        disparar_vencidos(&state, now_ms());
        super::rotinas_rotas::passo(&state, now_ms());
    });
}

/// Manda o que venceu. Conversa ocupada (fila recusou) ou fechada: tenta de novo no próximo passo,
/// até `TENTAR_ATE_MS`; depois marca como falha, com o motivo, para a tela mostrar.
pub(super) fn disparar_vencidos(state: &Arc<EngineState>, agora: u64) {
    let _trava = travar();
    let mut lista = ler_agendados(state);
    let mut mudou = false;
    for item in lista.iter_mut().filter(|a| a.estado == "agendado" && a.quando_ms <= agora) {
        let texto = format!("{PREFIXO_AGENDADO} {}", item.texto);
        let tentativa = match current(state, &item.conversa) {
            Ok((_, Some(_))) => enfileirar_sozinho(state, &item.conversa, &item.id, texto).map_err(|e| e.to_string()),
            Ok((_, None)) => Err("A conversa estava fechada na hora marcada".to_owned()),
            Err(_) => Err("A conversa foi apagada".to_owned()),
        };
        match tentativa {
            Ok(()) => { item.estado = "enviado".into(); item.enviado_ms = Some(agora); item.erro = None; mudou = true; }
            Err(motivo) if agora > item.quando_ms + TENTAR_ATE_MS => { item.estado = "falhou".into(); item.erro = Some(motivo); mudou = true; }
            Err(motivo) => { if item.erro.as_deref() != Some(&motivo) { item.erro = Some(motivo); mudou = true; } }
        }
    }
    if mudou { let _ = gravar(state, "agente-agendados.json", &lista); }
}
