//! Rotinas: um prompt, comando, fluxo ou mensagem que o OMNI roda sozinho em horários marcados —
//! todo dia, em dias da semana escolhidos ou em datas certas, com ou sem prazo de fim. Aqui só a
//! regra (validar e achar a próxima vez); quem roda e guarda o histórico é o engine.

use chrono::{DateTime, Datelike, Duration, Local, NaiveDate, NaiveTime, TimeZone};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Acao {
    /// `prompt` (um agente sem tela), `comando`, `fluxo` (um fluxo salvo), `conversa` (mensagem numa conversa
    /// aberta) ou `relatorio` (o que foi feito no dia, mandado para o celular; sem IA).
    pub tipo: String,
    #[serde(default)] pub projeto_id: String,
    /// O prompt, o comando, a tarefa do fluxo ou a mensagem.
    #[serde(default)] pub texto: String,
    /// Modelo de agente (tipo `prompt`). Vazio = `dev`.
    #[serde(default)] pub agente: String,
    #[serde(default)] pub fluxo_id: String,
    #[serde(default)] pub conversa: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Quando {
    /// `diaria`, `semanal` (nos `dias_semana`) ou `datas` (nas `datas`).
    pub frequencia: String,
    /// "HH:MM", um ou mais por dia.
    pub horarios: Vec<String>,
    /// 0 = domingo … 6 = sábado.
    #[serde(default)] pub dias_semana: Vec<u8>,
    /// "AAAA-MM-DD".
    #[serde(default)] pub datas: Vec<String>,
    /// Prazo: começa em / termina em ("AAAA-MM-DD", inclusive). Sem fim = para sempre.
    #[serde(default)] pub inicio: Option<String>,
    #[serde(default)] pub fim: Option<String>,
    /// Para depois de tantas execuções. Sem = sem limite.
    #[serde(default)] pub max_execucoes: Option<u32>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Rotina {
    #[serde(default)] pub id: String,
    pub nome: String,
    #[serde(default)] pub descricao: String,
    /// Cor da rotina na tela ("#rrggbb") e ícone (nome do kit de ícones).
    #[serde(default)] pub cor: String,
    #[serde(default)] pub icone: String,
    #[serde(default = "sim")] pub ativa: bool,
    pub acao: Acao,
    pub quando: Quando,
    /// Avisar no PC e no celular quando começa e quando termina.
    #[serde(default = "sim")] pub avisar_inicio: bool,
    #[serde(default = "sim")] pub avisar_fim: bool,
    #[serde(default)] pub criado_ms: u64,
    #[serde(default)] pub execucoes: u32,
    #[serde(default)] pub ultima_ms: Option<u64>,
    /// Calculada pelo engine a cada mudança e a cada execução. `None` = acabou (prazo ou limite) ou desligada.
    #[serde(default)] pub proxima_ms: Option<u64>,
}

fn sim() -> bool { true }

pub const TIPOS: [&str; 5] = ["prompt", "comando", "fluxo", "conversa", "relatorio"];
pub const TEXTO_MAX: usize = 20_000;

fn hora(texto: &str) -> Option<NaiveTime> { NaiveTime::parse_from_str(texto.trim(), "%H:%M").ok() }
fn data(texto: &str) -> Option<NaiveDate> { NaiveDate::parse_from_str(texto.trim(), "%Y-%m-%d").ok() }

pub fn validar(r: &Rotina) -> Result<(), String> {
    if r.nome.trim().is_empty() || r.nome.chars().count() > 80 { return Err("Dê um nome à rotina (até 80 letras)".into()); }
    if !TIPOS.contains(&r.acao.tipo.as_str()) { return Err("Escolha o que a rotina faz".into()); }
    if !matches!(r.acao.tipo.as_str(), "fluxo" | "relatorio") && r.acao.texto.trim().is_empty() { return Err("Escreva o que a rotina deve fazer".into()); }
    if r.acao.texto.len() > TEXTO_MAX { return Err("Texto longo demais".into()); }
    match r.acao.tipo.as_str() {
        "conversa" if r.acao.conversa.is_empty() => return Err("Escolha a conversa".into()),
        "fluxo" if r.acao.fluxo_id.is_empty() => return Err("Escolha o fluxo".into()),
        "prompt" | "comando" | "fluxo" if r.acao.projeto_id.is_empty() => return Err("Escolha o projeto".into()),
        _ => {}
    }
    let q = &r.quando;
    if q.horarios.is_empty() || q.horarios.len() > 24 || q.horarios.iter().any(|h| hora(h).is_none()) { return Err("Horário inválido (use HH:MM)".into()); }
    match q.frequencia.as_str() {
        "diaria" => {}
        "semanal" if q.dias_semana.is_empty() || q.dias_semana.iter().any(|d| *d > 6) => return Err("Escolha pelo menos um dia da semana".into()),
        "semanal" => {}
        "datas" if q.datas.is_empty() || q.datas.len() > 366 || q.datas.iter().any(|d| data(d).is_none()) => return Err("Escolha pelo menos uma data".into()),
        "datas" => {}
        _ => return Err("Frequência inválida".into()),
    }
    let (inicio, fim) = (q.inicio.as_deref().map(data), q.fim.as_deref().map(data));
    if matches!(inicio, Some(None)) || matches!(fim, Some(None)) { return Err("Prazo com data inválida".into()); }
    if let (Some(Some(i)), Some(Some(f))) = (inicio, fim) { if f < i { return Err("O fim do prazo vem antes do começo".into()); } }
    if q.max_execucoes == Some(0) { return Err("Limite de execuções precisa ser pelo menos 1".into()); }
    Ok(())
}

fn vale_no_dia(q: &Quando, dia: NaiveDate) -> bool {
    if q.inicio.as_deref().and_then(data).is_some_and(|i| dia < i) { return false; }
    if q.fim.as_deref().and_then(data).is_some_and(|f| dia > f) { return false; }
    match q.frequencia.as_str() {
        "diaria" => true,
        "semanal" => q.dias_semana.contains(&(dia.weekday().num_days_from_sunday() as u8)),
        "datas" => q.datas.iter().filter_map(|d| data(d)).any(|d| d == dia),
        _ => false,
    }
}

/// A próxima vez depois de `depois` (hora local), ou `None` se a rotina acabou.
pub fn proxima<Tz: TimeZone>(r: &Rotina, depois: DateTime<Tz>) -> Option<DateTime<Tz>> {
    if !r.ativa || r.quando.max_execucoes.is_some_and(|m| r.execucoes >= m) { return None; }
    let fuso = depois.timezone();
    let mut horarios: Vec<NaiveTime> = r.quando.horarios.iter().filter_map(|h| hora(h)).collect();
    horarios.sort();
    let hoje = depois.date_naive();
    // ponytail: varre até 2 anos dia a dia; datas mais longe que isso não disparam.
    for n in 0..731 {
        let dia = hoje + Duration::days(n);
        if !vale_no_dia(&r.quando, dia) { continue; }
        for h in &horarios {
            // Horário que não existe no dia (troca de horário de verão) pula para o próximo.
            if let Some(quando) = fuso.from_local_datetime(&dia.and_time(*h)).earliest() {
                if quando > depois { return Some(quando); }
            }
        }
    }
    None
}

/// Meia-noite de hoje (hora local) em ms e como texto ("2026-12-31 00:00:00", para o `git log --since`) e "31/12/2026".
pub fn inicio_do_dia(agora_ms: u64) -> Option<(u64, String, String)> {
    let agora = Local.timestamp_millis_opt(agora_ms as i64).single()?;
    let meia_noite = Local.from_local_datetime(&agora.date_naive().and_hms_opt(0, 0, 0)?).earliest()?;
    Some((meia_noite.timestamp_millis().max(0) as u64, meia_noite.format("%Y-%m-%d %H:%M:%S").to_string(), agora.format("%d/%m/%Y").to_string()))
}

/// `proxima` em ms, na hora local do PC.
pub fn proxima_ms(r: &Rotina, depois_ms: u64) -> Option<u64> {
    let depois = Local.timestamp_millis_opt(depois_ms as i64).single()?;
    proxima(r, depois).map(|d| d.timestamp_millis().max(0) as u64)
}

#[cfg(test)]
mod testes {
    use super::*;
    use chrono::Utc;

    fn rotina(quando: Quando) -> Rotina {
        Rotina { nome: "Testes".into(), ativa: true, acao: Acao { tipo: "comando".into(), projeto_id: "p".into(), texto: "npm test".into(), ..Default::default() }, quando, ..Default::default() }
    }
    fn em(texto: &str) -> DateTime<Utc> { DateTime::parse_from_rfc3339(texto).unwrap().with_timezone(&Utc) }

    #[test]
    fn diaria_cai_no_proximo_horario_do_dia_ou_do_dia_seguinte() {
        let r = rotina(Quando { frequencia: "diaria".into(), horarios: vec!["18:00".into(), "08:00".into()], ..Default::default() });
        assert_eq!(proxima(&r, em("2027-01-04T07:00:00Z")), Some(em("2027-01-04T08:00:00Z")));
        assert_eq!(proxima(&r, em("2027-01-04T08:00:00Z")), Some(em("2027-01-04T18:00:00Z")), "o horário exato já passou");
        assert_eq!(proxima(&r, em("2027-01-04T19:00:00Z")), Some(em("2027-01-05T08:00:00Z")));
    }

    #[test]
    fn semanal_so_nos_dias_escolhidos_e_respeita_o_prazo() {
        // 2027-01-04 é segunda. Segunda e terça às 09:00, até 2027-01-12.
        let mut r = rotina(Quando { frequencia: "semanal".into(), horarios: vec!["09:00".into()], dias_semana: vec![1, 2], fim: Some("2027-01-12".into()), ..Default::default() });
        assert!(validar(&r).is_ok());
        assert_eq!(proxima(&r, em("2027-01-05T10:00:00Z")), Some(em("2027-01-11T09:00:00Z")));
        assert_eq!(proxima(&r, em("2027-01-12T10:00:00Z")), None, "passou do fim do prazo");
        r.quando.max_execucoes = Some(3);
        r.execucoes = 3;
        assert_eq!(proxima(&r, em("2027-01-04T00:00:00Z")), None, "chegou no limite de execuções");
    }

    #[test]
    fn datas_certas_e_validacao() {
        let r = rotina(Quando { frequencia: "datas".into(), horarios: vec!["12:30".into()], datas: vec!["2027-03-01".into(), "2027-02-01".into()], ..Default::default() });
        assert_eq!(proxima(&r, em("2027-01-01T00:00:00Z")), Some(em("2027-02-01T12:30:00Z")));
        assert_eq!(proxima(&r, em("2027-03-02T00:00:00Z")), None);
        let mut errada = r.clone();
        errada.quando.horarios = vec!["25:00".into()];
        assert!(validar(&errada).is_err());
        errada = r.clone();
        errada.quando.frequencia = "semanal".into();
        assert!(validar(&errada).is_err(), "semanal sem dia");
        errada = r;
        errada.ativa = false;
        assert_eq!(proxima(&errada, em("2027-01-01T00:00:00Z")), None, "desligada não tem próxima");
    }
}
