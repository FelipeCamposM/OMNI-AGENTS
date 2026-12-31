//! Web Push: o aviso chega no celular com a página fechada. O aparelho assina pelo service worker
//! (chave pública VAPID daqui) e manda o `endpoint` do serviço de push dele (Google, Mozilla, Apple,
//! Microsoft); o engine cifra cada aviso (RFC 8291, aes128gcm) e entrega lá (RFC 8292, VAPID).
//!
//! - A chave privada VAPID fica em `push-vapid.json` e nunca sai do PC.
//! - Só se entrega a serviços de push conhecidos: o endpoint vem do aparelho, e sem a lista o engine
//!   viraria um "faça um POST para qualquer URL".
//! - Assinatura que o serviço diz que acabou (404/410) é apagada.
//!
//! Avisa: conversa que terminou um turno ou pede aprovação (conforme os ajustes do aparelho), aviso e
//! pergunta do agente, começo e fim de rotina. A página aberta também avisa sozinha; a mesma `tag`
//! faz um aviso trocar o outro em vez de duplicar.
use super::*;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine as _};
use ring::{aead, agreement, hmac, rand::{SecureRandom, SystemRandom}, signature::{self, EcdsaKeyPair, KeyPair}};
use std::{collections::HashMap, time::Duration};

const ASSINATURAS_MAX: usize = 20;
const SERVICOS: [&str; 5] = [".googleapis.com", ".mozilla.com", ".push.apple.com", ".notify.windows.com", ".mozaws.net"];
/// "Assunto" do VAPID: o serviço de push usa para contato em caso de abuso. O repositório público do app.
const ASSUNTO: &str = "https://github.com/FelipeCamposM/OMNI-AGENTS";

static TRAVA: Mutex<()> = Mutex::new(());
fn travar() -> std::sync::MutexGuard<'static, ()> { TRAVA.lock().unwrap_or_else(|e| e.into_inner()) }

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct Assinatura {
    endpoint: String,
    p256dh: String,
    auth: String,
    /// Mesmo jeito da página: `__ID__` vira o id da conversa.
    #[serde(default)] url_da_conversa: String,
    #[serde(default = "sim")] terminou: bool,
    #[serde(default = "sim")] aprovacao: bool,
    #[serde(default)] criado_ms: u64,
}
fn sim() -> bool { true }

#[derive(Deserialize)]
struct NovaAssinatura {
    endpoint: String,
    keys: Chaves,
    #[serde(default)] url_da_conversa: String,
    #[serde(default = "sim")] terminou: bool,
    #[serde(default = "sim")] aprovacao: bool,
}
#[derive(Deserialize)]
struct Chaves { p256dh: String, auth: String }

pub(super) fn rotas() -> Router<Arc<EngineState>> {
    Router::new()
        .route("/push/chave", get(chave))
        .route("/push/assinar", post(assinar))
        .route("/push/cancelar", post(cancelar))
        .route("/push/testar", post(testar))
}

fn arquivo(state: &EngineState, nome: &str) -> PathBuf { state.state_file.with_file_name(nome) }
fn ler_assinaturas(state: &EngineState) -> Vec<Assinatura> { omni_protocol::read_json_or_default(&arquivo(state, "push-assinaturas.json")) }

/// A chave VAPID do PC (cria na primeira vez).
fn chave_vapid(state: &EngineState) -> Result<EcdsaKeyPair, String> {
    let _trava = travar();
    let caminho = arquivo(state, "push-vapid.json");
    let rng = SystemRandom::new();
    let salvo: Value = omni_protocol::read_json_or_default(&caminho);
    let pkcs8 = match salvo["pkcs8"].as_str().and_then(|t| B64.decode(t).ok()) {
        Some(bytes) => bytes,
        None => {
            let novo = EcdsaKeyPair::generate_pkcs8(&signature::ECDSA_P256_SHA256_FIXED_SIGNING, &rng).map_err(|_| "Não consegui criar a chave de push")?;
            omni_protocol::atomic_write_json(&caminho, &json!({"pkcs8": B64.encode(novo.as_ref())})).map_err(|e| e.to_string())?;
            novo.as_ref().to_vec()
        }
    };
    EcdsaKeyPair::from_pkcs8(&signature::ECDSA_P256_SHA256_FIXED_SIGNING, &pkcs8, &rng).map_err(|_| "Chave de push estragada; apague push-vapid.json".into())
}

async fn chave(State(state): State<Arc<EngineState>>) -> Result<Json<Value>, ApiError> {
    let par = chave_vapid(&state).map_err(|e| error(StatusCode::INTERNAL_SERVER_ERROR, &e))?;
    Ok(Json(json!({"chave": B64.encode(par.public_key().as_ref())})))
}

fn servico_conhecido(endpoint: &str) -> bool {
    let Some(resto) = endpoint.strip_prefix("https://") else { return false };
    let host = resto.split(['/', '?', '#']).next().unwrap_or("").split(':').next().unwrap_or("").to_ascii_lowercase();
    SERVICOS.iter().any(|s| host.ends_with(s))
}

async fn assinar(State(state): State<Arc<EngineState>>, Json(nova): Json<NovaAssinatura>) -> Result<Json<Value>, ApiError> {
    if nova.endpoint.len() > 1000 || !servico_conhecido(&nova.endpoint) { return Err(error(StatusCode::BAD_REQUEST, "Serviço de push desconhecido")); }
    let (p256dh, auth) = (B64.decode(nova.keys.p256dh.trim_end_matches('=')), B64.decode(nova.keys.auth.trim_end_matches('=')));
    if !matches!((&p256dh, &auth), (Ok(p), Ok(a)) if p.len() == 65 && a.len() == 16) { return Err(error(StatusCode::BAD_REQUEST, "Chaves da assinatura inválidas")); }
    if nova.url_da_conversa.len() > 300 { return Err(error(StatusCode::BAD_REQUEST, "Endereço longo demais")); }
    let _trava = travar();
    let mut lista = ler_assinaturas(&state);
    lista.retain(|a| a.endpoint != nova.endpoint);
    lista.push(Assinatura { endpoint: nova.endpoint, p256dh: nova.keys.p256dh, auth: nova.keys.auth, url_da_conversa: nova.url_da_conversa,
        terminou: nova.terminou, aprovacao: nova.aprovacao, criado_ms: now_ms() });
    let excesso = lista.len().saturating_sub(ASSINATURAS_MAX);
    lista.drain(..excesso);
    omni_protocol::atomic_write_json(&arquivo(&state, "push-assinaturas.json"), &lista).map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Não foi possível salvar"))?;
    Ok(Json(json!({"ok": true})))
}

#[derive(Deserialize)]
struct SoEndpoint { endpoint: String }
async fn cancelar(State(state): State<Arc<EngineState>>, Json(corpo): Json<SoEndpoint>) -> Result<Json<Value>, ApiError> {
    let _trava = travar();
    let mut lista = ler_assinaturas(&state);
    lista.retain(|a| a.endpoint != corpo.endpoint);
    omni_protocol::atomic_write_json(&arquivo(&state, "push-assinaturas.json"), &lista).map_err(|_| error(StatusCode::INTERNAL_SERVER_ERROR, "Não foi possível salvar"))?;
    Ok(Json(json!({"ok": true})))
}

async fn testar(State(state): State<Arc<EngineState>>, Json(corpo): Json<SoEndpoint>) -> Result<Json<Value>, ApiError> {
    let alvo = ler_assinaturas(&state).into_iter().find(|a| a.endpoint == corpo.endpoint).ok_or_else(|| error(StatusCode::NOT_FOUND, "Este aparelho não está assinado"))?;
    let par = chave_vapid(&state).map_err(|e| error(StatusCode::INTERNAL_SERVER_ERROR, &e))?;
    let carga = json!({"titulo": "OMNI AGENTS", "corpo": "Teste de aviso: chegou com a página fechada.", "tag": "teste-push", "url": "/"});
    entregar(&par, &alvo, &carga.to_string()).await.map_err(|e| error(StatusCode::BAD_GATEWAY, &e))?;
    Ok(Json(json!({"ok": true})))
}

/* ── Cifrar e entregar ─────────────────────────────────────────────────────────────────────── */

fn hmac256(chave: &[u8], dados: &[&[u8]]) -> [u8; 32] {
    let chave = hmac::Key::new(hmac::HMAC_SHA256, chave);
    let mut ctx = hmac::Context::with_key(&chave);
    for d in dados { ctx.update(d); }
    ctx.sign().as_ref().try_into().expect("32 bytes")
}

/// RFC 8291: corpo `aes128gcm` cifrado para a chave do aparelho. `sal` e a chave efêmera entram de
/// fora só para o teste ter valores conhecidos.
fn cifrar(carga: &[u8], p256dh: &[u8], auth: &[u8], sal: [u8; 16], efemera: agreement::EphemeralPrivateKey) -> Result<Vec<u8>, String> {
    let publica = efemera.compute_public_key().map_err(|_| "chave efêmera")?;
    let publica = publica.as_ref().to_vec();
    let segredo = agreement::agree_ephemeral(efemera, &agreement::UnparsedPublicKey::new(&agreement::ECDH_P256, p256dh), |s| s.to_vec())
        .map_err(|_| "chave do aparelho inválida")?;
    let prk_chave = hmac256(auth, &[&segredo]);
    let ikm = hmac256(&prk_chave, &[b"WebPush: info\0", p256dh, &publica, &[1]]);
    let prk = hmac256(&sal, &[&ikm]);
    let cek = hmac256(&prk, &[b"Content-Encoding: aes128gcm\0", &[1]]);
    let nonce = hmac256(&prk, &[b"Content-Encoding: nonce\0", &[1]]);
    let chave = aead::LessSafeKey::new(aead::UnboundKey::new(&aead::AES_128_GCM, &cek[..16]).map_err(|_| "aes")?);
    let mut dados = carga.to_vec();
    dados.push(2); // último (e único) registro, sem enchimento
    chave.seal_in_place_append_tag(aead::Nonce::try_assume_unique_for_key(&nonce[..12]).map_err(|_| "nonce")?, aead::Aad::empty(), &mut dados).map_err(|_| "cifrar")?;
    let mut corpo = Vec::with_capacity(86 + dados.len());
    corpo.extend_from_slice(&sal);
    corpo.extend_from_slice(&4096u32.to_be_bytes());
    corpo.push(publica.len() as u8);
    corpo.extend_from_slice(&publica);
    corpo.extend_from_slice(&dados);
    Ok(corpo)
}

/// RFC 8292: JWT ES256 para a origem do serviço, válido por 12 h.
fn vapid(par: &EcdsaKeyPair, endpoint: &str) -> Result<String, String> {
    let origem: String = endpoint.splitn(4, '/').take(3).collect::<Vec<_>>().join("/");
    let cabecalho = B64.encode(br#"{"typ":"JWT","alg":"ES256"}"#);
    let corpo = B64.encode(json!({"aud": origem, "exp": now_ms() / 1000 + 12 * 3600, "sub": ASSUNTO}).to_string());
    let assinar = format!("{cabecalho}.{corpo}");
    let assinatura = par.sign(&SystemRandom::new(), assinar.as_bytes()).map_err(|_| "assinar")?;
    Ok(format!("vapid t={assinar}.{}, k={}", B64.encode(assinatura.as_ref()), B64.encode(par.public_key().as_ref())))
}

fn cliente() -> Result<reqwest::Client, String> {
    if rustls::crypto::CryptoProvider::get_default().is_none() { let _ = rustls::crypto::ring::default_provider().install_default(); }
    reqwest::Client::builder().timeout(Duration::from_secs(15)).build().map_err(|e| e.to_string())
}

/// Erro com "acabou" = assinatura morta (o aparelho desinstalou ou revogou): apagar.
async fn entregar(par: &EcdsaKeyPair, alvo: &Assinatura, carga: &str) -> Result<(), String> {
    let p256dh = B64.decode(alvo.p256dh.trim_end_matches('=')).map_err(|_| "p256dh")?;
    let auth = B64.decode(alvo.auth.trim_end_matches('=')).map_err(|_| "auth")?;
    let rng = SystemRandom::new();
    let mut sal = [0u8; 16];
    rng.fill(&mut sal).map_err(|_| "aleatório")?;
    let efemera = agreement::EphemeralPrivateKey::generate(&agreement::ECDH_P256, &rng).map_err(|_| "chave efêmera")?;
    let corpo = cifrar(carga.as_bytes(), &p256dh, &auth, sal, efemera)?;
    let resposta = cliente()?.post(&alvo.endpoint)
        .header("Authorization", vapid(par, &alvo.endpoint)?)
        .header("Content-Encoding", "aes128gcm").header("Content-Type", "application/octet-stream")
        .header("TTL", "86400").header("Urgency", "high")
        .body(corpo).send().await.map_err(|e| format!("serviço de push fora do ar: {e}"))?;
    match resposta.status().as_u16() {
        200..=299 => Ok(()),
        404 | 410 => Err("acabou".into()),
        codigo => Err(format!("serviço de push recusou ({codigo})")),
    }
}

#[derive(Clone, Copy, PartialEq)]
pub(super) enum Tipo { Geral, Terminou, Aprovacao }

/// Manda para todo aparelho assinado, sem segurar quem chamou (thread própria).
pub(super) fn enviar(state: &Arc<EngineState>, tipo: Tipo, titulo: &str, corpo: &str, tag: &str, conversa: Option<&str>) {
    let assinaturas: Vec<Assinatura> = ler_assinaturas(state).into_iter()
        .filter(|a| match tipo { Tipo::Geral => true, Tipo::Terminou => a.terminou, Tipo::Aprovacao => a.aprovacao })
        .collect();
    if assinaturas.is_empty() { return; }
    let Ok(par) = chave_vapid(state) else { return };
    let (state, titulo, corpo, tag, conversa) = (state.clone(), titulo.to_owned(), corpo.chars().take(300).collect::<String>(), tag.to_owned(), conversa.map(str::to_owned));
    std::thread::spawn(move || {
        let Ok(rt) = tokio::runtime::Builder::new_current_thread().enable_all().build() else { return };
        let mortas: Vec<String> = rt.block_on(async {
            let mut mortas = Vec::new();
            for a in &assinaturas {
                let url = match (&conversa, a.url_da_conversa.contains("__ID__")) {
                    (Some(id), true) => a.url_da_conversa.replace("__ID__", &urlencode(id)),
                    _ => "/".to_owned(),
                };
                let carga = json!({"titulo": titulo, "corpo": corpo, "tag": tag, "url": url}).to_string();
                if let Err(erro) = entregar(&par, a, &carga).await {
                    if erro == "acabou" { mortas.push(a.endpoint.clone()); } else { eprintln!("[push] {erro}"); }
                }
            }
            mortas
        });
        if !mortas.is_empty() {
            let _trava = travar();
            let mut lista = ler_assinaturas(&state);
            lista.retain(|a| !mortas.contains(&a.endpoint));
            let _ = omni_protocol::atomic_write_json(&arquivo(&state, "push-assinaturas.json"), &lista);
        }
    });
}

fn urlencode(texto: &str) -> String {
    texto.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

/// Conversa que acabou de pedir você (fim de turno ou aprovação): o `attention_seq` subiu.
/// A primeira passada só guarda os números, para não avisar o que já estava pendente.
pub(super) fn olhar_atencao(state: &Arc<EngineState>, vistos: &mut Option<HashMap<String, u64>>) {
    let vivas: Vec<(String, u64, SessionState, String)> = match state.sessions.lock() {
        Ok(sessoes) => sessoes.values().filter_map(|e| match e {
            SessionEntry::Live(s) => s.meta.lock().ok().and_then(|m| Some((m.conversation_id.clone()?, m.attention_seq, m.state.clone(), m.name.clone()))),
            _ => None,
        }).collect(),
        Err(_) => return,
    };
    let primeira = vistos.is_none();
    let mapa = vistos.get_or_insert_with(HashMap::new);
    for (conversa, seq, estado, nome) in vivas {
        let antes = mapa.insert(conversa.clone(), seq);
        if primeira || antes.is_none_or(|a| a >= seq) { continue; }
        let titulo_da_conversa = omni_core::conversations::read_index(state.state_file.parent().unwrap_or(Path::new(".")))
            .into_iter().find(|c| c.id == conversa).map(|c| c.title).unwrap_or(nome);
        match estado {
            SessionState::ApprovalRequired => enviar(state, Tipo::Aprovacao, "Aprovação pendente", &titulo_da_conversa, &conversa, Some(&conversa)),
            SessionState::Answered => enviar(state, Tipo::Terminou, "Agente terminou", &titulo_da_conversa, &conversa, Some(&conversa)),
            _ => {}
        }
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    /// Ida e volta: o "aparelho" (chave dele + `auth`) decifra o corpo pelo caminho do navegador
    /// (RFC 8291 §3.4, lado do user agent) e lê a carga original.
    #[test]
    fn aparelho_decifra_o_que_o_engine_cifrou() {
        let rng = SystemRandom::new();
        let aparelho = agreement::EphemeralPrivateKey::generate(&agreement::ECDH_P256, &rng).unwrap();
        let p256dh = aparelho.compute_public_key().unwrap().as_ref().to_vec();
        let auth = [7u8; 16];
        let sal = [9u8; 16];
        let carga = b"When I grow up, I want to be a watermelon";
        let corpo = cifrar(carga, &p256dh, &auth, sal, agreement::EphemeralPrivateKey::generate(&agreement::ECDH_P256, &rng).unwrap()).unwrap();
        assert_eq!((&corpo[..16], &corpo[16..20], corpo[20], corpo[21]), (&sal[..], &4096u32.to_be_bytes()[..], 65, 4));
        let do_servidor = &corpo[21..86];
        let segredo = agreement::agree_ephemeral(aparelho, &agreement::UnparsedPublicKey::new(&agreement::ECDH_P256, do_servidor), |s| s.to_vec()).unwrap();
        let ikm = hmac256(&hmac256(&auth, &[&segredo]), &[b"WebPush: info\0", &p256dh, do_servidor, &[1]]);
        let prk = hmac256(&corpo[..16], &[&ikm]);
        let cek = hmac256(&prk, &[b"Content-Encoding: aes128gcm\0", &[1]]);
        let nonce = hmac256(&prk, &[b"Content-Encoding: nonce\0", &[1]]);
        let chave = aead::LessSafeKey::new(aead::UnboundKey::new(&aead::AES_128_GCM, &cek[..16]).unwrap());
        let mut cifrado = corpo[86..].to_vec();
        let aberto = chave.open_in_place(aead::Nonce::try_assume_unique_for_key(&nonce[..12]).unwrap(), aead::Aad::empty(), &mut cifrado).unwrap();
        assert_eq!(&aberto[..aberto.len() - 1], carga);
        assert_eq!(aberto[aberto.len() - 1], 2, "delimitador do último registro");
    }

    #[test]
    fn so_entrega_a_servicos_de_push_conhecidos() {
        assert!(servico_conhecido("https://fcm.googleapis.com/fcm/send/abc"));
        assert!(servico_conhecido("https://web.push.apple.com/QAbc"));
        assert!(servico_conhecido("https://updates.push.services.mozilla.com/wpush/v2/x"));
        assert!(!servico_conhecido("http://fcm.googleapis.com/x"), "sem https");
        assert!(!servico_conhecido("https://googleapis.com.evil.io/x"));
        assert!(!servico_conhecido("https://127.0.0.1:47321/x"));
    }

    #[test]
    fn jwt_do_vapid_tem_origem_e_chave() {
        let rng = SystemRandom::new();
        let pkcs8 = EcdsaKeyPair::generate_pkcs8(&signature::ECDSA_P256_SHA256_FIXED_SIGNING, &rng).unwrap();
        let par = EcdsaKeyPair::from_pkcs8(&signature::ECDSA_P256_SHA256_FIXED_SIGNING, pkcs8.as_ref(), &rng).unwrap();
        let cabecalho = vapid(&par, "https://fcm.googleapis.com/fcm/send/abc").unwrap();
        let jwt = cabecalho.strip_prefix("vapid t=").unwrap().split(", k=").next().unwrap();
        let claims: Value = serde_json::from_slice(&B64.decode(jwt.split('.').nth(1).unwrap()).unwrap()).unwrap();
        assert_eq!(claims["aud"], "https://fcm.googleapis.com");
        // A assinatura confere com a chave pública que vai no `k=`.
        let (assinado, assinatura) = jwt.rsplit_once('.').unwrap();
        signature::UnparsedPublicKey::new(&signature::ECDSA_P256_SHA256_FIXED, par.public_key().as_ref())
            .verify(assinado.as_bytes(), &B64.decode(assinatura).unwrap()).unwrap();
    }
}
