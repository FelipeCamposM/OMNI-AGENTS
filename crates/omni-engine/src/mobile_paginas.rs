//! Fluxos salvos, modelos de agente e Conhecimento pela API do engine: o que o app do PC faz pelos
//! comandos do Tauri, a web e o celular fazem por aqui (mesmas regras de `omni_core`/`omni_rag`).
//!
//! Projeto chega pelo caminho, mas só vale caminho de projeto que o PC publicou: a web nunca escolhe
//! uma pasta qualquer para gravar.
use super::*;
use omni_core::{agentes, fluxos};
use std::io::{Read, Write as _};
use std::process::Stdio;
use std::time::{Duration, Instant};

const RESULTADOS: usize = 10;
const CRIACAO_MAX: Duration = Duration::from_secs(300);
const ENVIO_MAX: usize = 25 * 1024 * 1024;

pub(super) fn rotas() -> Router<Arc<EngineState>> {
    Router::new()
        .route("/fluxos", get(fluxos_listar))
        .route("/fluxos/salvar", post(fluxos_salvar))
        .route("/fluxos/apagar", post(fluxos_apagar))
        .route("/fluxos/validar", post(fluxos_validar))
        .route("/fluxos/criar-com-ia", post(fluxos_criar_com_ia))
        .route("/agentes", get(agentes_listar))
        .route("/agentes/modelos", get(agentes_modelos))
        .route("/agentes/salvar", post(agentes_salvar))
        .route("/agentes/apagar", post(agentes_apagar))
        .route("/agentes/restaurar", post(agentes_restaurar))
        .route("/agentes/criar-com-ia", post(agentes_criar_com_ia))
        .route("/conhecimento/fontes", get(rag_fontes))
        .route("/conhecimento/buscar", get(rag_buscar))
        .route("/conhecimento/remover", post(rag_remover))
        .route("/conhecimento/enviar", post(rag_enviar).layer(DefaultBodyLimit::max(ENVIO_MAX)))
        .route("/conhecimento/memoria", get(rag_memoria).post(rag_memoria_ligar))
        .route("/conhecimento/notas", get(rag_notas))
        .route("/conhecimento/claude", get(rag_claude).post(rag_claude_ligar))
}

type R<T> = Result<Json<T>, ApiError>;
fn ruim(e: impl std::fmt::Display) -> ApiError { error(StatusCode::BAD_REQUEST, &e.to_string()) }
async fn bloqueante<T: Send + 'static>(f: impl FnOnce() -> Result<T, ApiError> + Send + 'static) -> R<T> {
    tokio::task::spawn_blocking(f).await.map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Falha interna"))?.map(Json)
}

/// Caminho de projeto publicado pelo PC (comparação sem diferenciar barra nem caixa), ou erro.
fn projeto_conhecido(state: &EngineState, caminho: Option<&str>) -> Result<Option<PathBuf>, ApiError> {
    let Some(caminho) = caminho.map(str::trim).filter(|c| !c.is_empty()) else { return Ok(None) };
    let norma = |p: &str| p.replace('\\', "/").trim_end_matches('/').to_lowercase();
    known_projects(state).into_iter().find(|p| !p.path.is_empty() && norma(&p.path) == norma(caminho))
        .map(|p| Some(PathBuf::from(p.path))).ok_or_else(|| error(StatusCode::NOT_FOUND, "Projeto não encontrado neste PC"))
}

fn pasta(escopo: &str, projeto: Option<&Path>, global: Option<PathBuf>, do_projeto: fn(&Path) -> PathBuf) -> Result<PathBuf, ApiError> {
    match (escopo, projeto) {
        ("global", _) => global.ok_or_else(|| ruim("Pasta do usuário indisponível")),
        ("projeto", Some(p)) => Ok(do_projeto(p)),
        ("projeto", None) => Err(ruim("Abra um projeto para salvar nele")),
        _ => Err(ruim("Escopo precisa ser global ou projeto")),
    }
}

#[derive(Deserialize)]
struct NoProjeto { #[serde(default)] projeto: Option<String> }

/* ── Fluxos ────────────────────────────────────────────────────────────────────────────────── */

async fn fluxos_listar(State(state): State<Arc<EngineState>>, Query(q): Query<NoProjeto>) -> R<Vec<fluxos::FluxoSalvo>> {
    bloqueante(move || { let p = projeto_conhecido(&state, q.projeto.as_deref())?; Ok(fluxos::listar(fluxos::pasta_global().as_deref(), p.as_deref())) }).await
}

#[derive(Deserialize)]
struct SalvarFluxo { escopo: String, #[serde(default)] projeto: Option<String>, fluxo: fluxos::Fluxo, #[serde(default)] id_anterior: Option<String> }
async fn fluxos_salvar(State(state): State<Arc<EngineState>>, Json(c): Json<SalvarFluxo>) -> R<String> {
    bloqueante(move || {
        let p = projeto_conhecido(&state, c.projeto.as_deref())?;
        let pasta = pasta(&c.escopo, p.as_deref(), fluxos::pasta_global(), fluxos::pasta_do_projeto)?;
        let caminho = fluxos::salvar(&pasta, &c.fluxo).map_err(ruim)?;
        if let Some(antigo) = c.id_anterior.filter(|i| i != &c.fluxo.id) { fluxos::apagar(&pasta, &antigo).map_err(ruim)?; }
        Ok(caminho.to_string_lossy().into_owned())
    }).await
}

#[derive(Deserialize)]
struct Apagar { escopo: String, #[serde(default)] projeto: Option<String>, #[serde(alias = "nome")] id: String }
async fn fluxos_apagar(State(state): State<Arc<EngineState>>, Json(c): Json<Apagar>) -> R<Value> {
    bloqueante(move || {
        let p = projeto_conhecido(&state, c.projeto.as_deref())?;
        fluxos::apagar(&pasta(&c.escopo, p.as_deref(), fluxos::pasta_global(), fluxos::pasta_do_projeto)?, &c.id).map_err(ruim)?;
        Ok(json!({"ok": true}))
    }).await
}

#[derive(Deserialize)]
struct SoFluxo { fluxo: fluxos::Fluxo }
async fn fluxos_validar(Json(c): Json<SoFluxo>) -> R<Value> {
    fluxos::validar(&c.fluxo).map_err(ruim)?;
    Ok(Json(json!({"ok": true})))
}

#[derive(Deserialize)]
struct CriarComIa { descricao: String, #[serde(default)] projeto: Option<String>, #[serde(default)] cli: Option<String>, #[serde(default)] conta: Option<String> }
async fn fluxos_criar_com_ia(State(state): State<Arc<EngineState>>, Json(c): Json<CriarComIa>) -> R<fluxos::FluxoGerado> {
    bloqueante(move || {
        let descricao = c.descricao.trim();
        if descricao.len() < 10 { return Err(ruim("Descreva o fluxo com um pouco mais de detalhe")); }
        let p = projeto_conhecido(&state, c.projeto.as_deref())?;
        let lista: Vec<agentes::ModeloDeAgente> = agentes::listar(agentes::pasta_global().as_deref(), p.as_deref()).into_iter().map(|a| a.modelo).collect();
        let nomes: Vec<String> = lista.iter().map(|a| a.name.clone()).collect();
        let perfis = omni_core::profiles(state.state_file.parent().unwrap_or(Path::new(".")));
        let pedido = fluxos::pedido_de_fluxo(descricao, &lista, &agentes::modelos_em_texto(&agentes::modelos_disponiveis(&perfis), "claude"));
        let primeira = claude_sem_tela(&state, fluxos::SISTEMA_CRIAR_FLUXO, &pedido, None).map_err(ruim)?;
        match fluxos::fluxo_da_resposta(&primeira, &nomes) {
            Ok(f) => Ok(f),
            Err(erro) => {
                let correcao = format!("{pedido}\n\n## Sua resposta anterior\n{primeira}\n\n## Problema encontrado\n{erro}\n\nCorrija e devolva só o JSON completo.");
                let segunda = claude_sem_tela(&state, fluxos::SISTEMA_CRIAR_FLUXO, &correcao, None).map_err(ruim)?;
                fluxos::fluxo_da_resposta(&segunda, &nomes).map_err(|e| ruim(format!("A IA não conseguiu montar um fluxo válido: {e}")))
            }
        }
    }).await
}

/// O Claude sem tela (opus, esforço alto) numa conta com login, como a criação com IA do app.
fn claude_sem_tela(state: &EngineState, sistema: &str, pedido: &str, conta: Option<&str>) -> Result<String, String> {
    let exe = crate::fluxos::executavel("claude").ok_or("A criação com IA usa o Claude Code, que não foi encontrado neste PC")?;
    let perfis = omni_core::profiles(state.state_file.parent().unwrap_or(Path::new(".")));
    let perfil = perfis.iter().filter(|p| p.provider == "claude").find(|p| conta.is_some_and(|c| c == p.id))
        .or_else(|| perfis.iter().find(|p| p.provider == "claude" && p.authenticated)).ok_or("Nenhuma conta do Claude com login")?;
    let mut c = crate::fluxos::comando_da_cli(&exe);
    crate::fluxos::sem_janela(&mut c);
    c.args(["-p", "--output-format", "json", "--model", "opus", "--effort", "high"]).arg("--append-system-prompt").arg(sistema)
        .envs(omni_core::env_for(perfil)).current_dir(std::env::temp_dir())
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut filho = c.spawn().map_err(|e| format!("Não consegui abrir o Claude: {e}"))?;
    filho.stdin.take().ok_or("sem stdin")?.write_all(pedido.as_bytes()).map_err(|e| e.to_string())?;
    let mut stdout = filho.stdout.take().ok_or("sem stdout")?;
    let leitor = std::thread::spawn(move || { let mut s = String::new(); let _ = stdout.read_to_string(&mut s); s });
    let inicio = Instant::now();
    let status = loop {
        if let Some(status) = filho.try_wait().map_err(|e| e.to_string())? { break status; }
        if inicio.elapsed() > CRIACAO_MAX { let _ = filho.kill(); return Err("A IA demorou demais para responder; tente de novo".into()); }
        std::thread::sleep(Duration::from_millis(200));
    };
    let saida = leitor.join().unwrap_or_default();
    let resultado = serde_json::from_str::<Value>(&saida).ok().and_then(|v| v["result"].as_str().map(str::to_owned));
    if !status.success() {
        let mut erro = String::new();
        filho.stderr.take().map(|mut s| s.read_to_string(&mut erro));
        return Err(format!("O Claude não conseguiu responder: {}", resultado.unwrap_or_else(|| erro.lines().last().unwrap_or("sem detalhe").to_owned())));
    }
    Ok(resultado.unwrap_or(saida))
}

/* ── Modelos de agente ─────────────────────────────────────────────────────────────────────── */

async fn agentes_listar(State(state): State<Arc<EngineState>>, Query(q): Query<NoProjeto>) -> R<Vec<agentes::AgenteSalvo>> {
    bloqueante(move || { let p = projeto_conhecido(&state, q.projeto.as_deref())?; Ok(agentes::listar(agentes::pasta_global().as_deref(), p.as_deref())) }).await
}
async fn agentes_modelos(State(state): State<Arc<EngineState>>) -> R<std::collections::BTreeMap<String, Vec<agentes::ModeloDaCli>>> {
    bloqueante(move || Ok(agentes::modelos_disponiveis(&omni_core::profiles(state.state_file.parent().unwrap_or(Path::new(".")))))).await
}

#[derive(Deserialize)]
struct SalvarAgente { escopo: String, #[serde(default)] projeto: Option<String>, modelo: agentes::ModeloDeAgente, #[serde(default)] nome_anterior: Option<String> }
async fn agentes_salvar(State(state): State<Arc<EngineState>>, Json(c): Json<SalvarAgente>) -> R<String> {
    bloqueante(move || {
        let p = projeto_conhecido(&state, c.projeto.as_deref())?;
        let pasta = pasta(&c.escopo, p.as_deref(), agentes::pasta_global(), agentes::pasta_do_projeto)?;
        let caminho = agentes::salvar(&pasta, &c.modelo).map_err(ruim)?;
        if let Some(antigo) = c.nome_anterior.filter(|n| n != &c.modelo.name) { agentes::apagar(&pasta, &antigo).map_err(ruim)?; }
        Ok(caminho.to_string_lossy().into_owned())
    }).await
}
async fn agentes_apagar(State(state): State<Arc<EngineState>>, Json(c): Json<Apagar>) -> R<Value> {
    bloqueante(move || {
        let p = projeto_conhecido(&state, c.projeto.as_deref())?;
        agentes::apagar(&pasta(&c.escopo, p.as_deref(), agentes::pasta_global(), agentes::pasta_do_projeto)?, &c.id).map_err(ruim)?;
        Ok(json!({"ok": true}))
    }).await
}
async fn agentes_restaurar() -> R<Value> {
    bloqueante(|| {
        agentes::restaurar_kit(&agentes::pasta_global().ok_or_else(|| ruim("Pasta do usuário indisponível"))?).map_err(ruim)?;
        Ok(json!({"ok": true}))
    }).await
}
async fn agentes_criar_com_ia(State(state): State<Arc<EngineState>>, Json(c): Json<CriarComIa>) -> R<agentes::ModeloDeAgente> {
    bloqueante(move || {
        let descricao = c.descricao.trim();
        if descricao.len() < 8 { return Err(ruim("Descreva o agente com um pouco mais de detalhe")); }
        let cli = c.cli.unwrap_or_else(|| "claude".into());
        if !agentes::CLIS.contains(&cli.as_str()) { return Err(ruim("CLI inválida")); }
        let p = projeto_conhecido(&state, c.projeto.as_deref())?;
        let perfis = omni_core::profiles(state.state_file.parent().unwrap_or(Path::new(".")));
        let existentes: Vec<String> = agentes::listar(agentes::pasta_global().as_deref(), p.as_deref()).into_iter().map(|a| a.modelo.name).collect();
        let pedido = agentes::pedido_de_criacao(descricao, &cli, &agentes::modelos_em_texto(&agentes::modelos_disponiveis(&perfis), &cli), &existentes);
        let resposta = claude_sem_tela(&state, agentes::SISTEMA_CRIAR_AGENTE, &pedido, c.conta.as_deref()).map_err(ruim)?;
        let mut modelo = agentes::modelo_da_resposta(&resposta).ok_or_else(|| ruim("A resposta da IA não veio no formato de agente; tente de novo"))?;
        modelo.cli = cli;
        if existentes.contains(&modelo.name) { modelo.name = format!("{}-2", modelo.name).chars().take(40).collect(); }
        Ok(modelo)
    }).await
}

/* ── Conhecimento ──────────────────────────────────────────────────────────────────────────── */

fn base() -> Result<omni_rag::Base, ApiError> {
    omni_rag::Base::abrir(&omni_rag::caminho_padrao().ok_or_else(|| ruim("pasta de dados não encontrada"))?).map_err(ruim)
}
fn caminho_rag() -> Result<PathBuf, ApiError> { omni_rag::caminho_padrao().ok_or_else(|| ruim("pasta de dados não encontrada")) }

async fn rag_fontes() -> R<Vec<omni_rag::Fonte>> { bloqueante(|| base()?.listar().map_err(ruim)).await }

#[derive(Deserialize)]
struct Busca { #[serde(default)] q: String }
async fn rag_buscar(Query(b): Query<Busca>) -> R<Vec<omni_rag::Resultado>> {
    bloqueante(move || base()?.buscar(&b.q, RESULTADOS).map_err(ruim)).await
}

#[derive(Deserialize)]
struct SoId { id: i64 }
async fn rag_remover(Json(c): Json<SoId>) -> R<Value> {
    bloqueante(move || { base()?.remover(c.id).map_err(ruim)?; Ok(json!({"ok": true})) }).await
}

#[derive(Deserialize)]
struct Envio { nome: String }
/// Arquivo mandado da web/celular: fica numa pasta do engine e entra na base em segundo plano.
async fn rag_enviar(State(state): State<Arc<EngineState>>, Query(e): Query<Envio>, corpo: axum::body::Bytes) -> R<Value> {
    let nome: String = Path::new(&e.nome).file_name().and_then(|n| n.to_str()).unwrap_or("").chars()
        .filter(|c| !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') && !c.is_control()).take(120).collect();
    if nome.trim().is_empty() || nome.starts_with('.') { return Err(ruim("Nome de arquivo inválido")); }
    if corpo.is_empty() { return Err(ruim("Arquivo vazio")); }
    let pasta = state.state_file.with_file_name("conhecimento-enviados");
    bloqueante(move || {
        fs::create_dir_all(&pasta).map_err(ruim)?;
        let caminho = pasta.join(format!("{}-{nome}", now_ms()));
        fs::write(&caminho, &corpo).map_err(ruim)?;
        let mut base = base()?;
        std::thread::spawn(move || { if let Err(erro) = base.adicionar(&caminho) { eprintln!("omni-rag: {}: {erro}", caminho.display()); } });
        Ok(json!({"ok": true}))
    }).await
}

async fn rag_memoria() -> R<Value> {
    bloqueante(|| Ok(json!({"ligada": omni_rag::ganchos::memoria_ligada(&caminho_rag()?), "notas": base()?.total_de_notas()}))).await
}
#[derive(Deserialize)]
struct Ligada { #[serde(alias = "ligado")] ligada: bool }
async fn rag_memoria_ligar(Json(c): Json<Ligada>) -> R<Value> {
    bloqueante(move || { omni_rag::ganchos::ligar_memoria(&caminho_rag()?, c.ligada).map_err(ruim)?; Ok(json!({"ok": true})) }).await
}
async fn rag_notas() -> R<Vec<omni_rag::memoria::NotaNaTela>> { bloqueante(|| Ok(base()?.todas_as_notas())).await }
async fn rag_claude() -> R<bool> { bloqueante(|| Ok(omni_rag::ganchos::mcp_ligado(&caminho_rag()?))).await }
async fn rag_claude_ligar(Json(c): Json<Ligada>) -> R<Value> {
    bloqueante(move || { omni_rag::ganchos::ligar_mcp(&caminho_rag()?, c.ligada).map_err(ruim)?; Ok(json!({"ok": true})) }).await
}
