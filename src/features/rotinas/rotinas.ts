import { request } from "../../mobile/api";

/** Espelho de `omni_core::rotinas`. */
export type TipoDeAcao = "prompt" | "comando" | "fluxo" | "conversa" | "relatorio";
export type Frequencia = "diaria" | "semanal" | "datas";
export interface Rotina {
  id: string; nome: string; descricao: string; cor: string; icone: string; ativa: boolean;
  acao: { tipo: TipoDeAcao; projeto_id: string; texto: string; agente: string; fluxo_id: string; conversa: string };
  quando: {
    frequencia: Frequencia; horarios: string[]; dias_semana: number[]; datas: string[];
    inicio: string | null; fim: string | null; max_execucoes: number | null;
  };
  avisar_inicio: boolean; avisar_fim: boolean;
  criado_ms?: number; execucoes?: number; ultima_ms?: number | null; proxima_ms?: number | null;
}
export type StatusDaExecucao = "rodando" | "concluido" | "falhou" | "cancelado" | "pulada";
export interface ExecucaoDeRotina {
  id: string; rotina_id: string; nome: string; cor: string; icone: string; tipo: TipoDeAcao;
  inicio_ms: number; fim_ms: number | null; status: StatusDaExecucao; execucao: string | null; conversa: string | null;
  resumo: string; erro: string | null; manual: boolean; avisar_inicio: boolean; avisar_fim: boolean;
}

const json = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const e = encodeURIComponent;
export const listarRotinas = () => request<Rotina[]>("/rotinas");
export const salvarRotina = (r: Rotina) => request<Rotina>("/rotinas", json(r));
export const apagarRotina = (id: string) => request(`/rotinas/${e(id)}/apagar`, json({}));
export const rodarRotina = (id: string) => request<ExecucaoDeRotina>(`/rotinas/${e(id)}/rodar`, json({}));
export const listarExecucoes = () => request<ExecucaoDeRotina[]>("/rotinas/execucoes");
export const cancelarExecucao = (id: string) => request(`/rotinas/execucoes/${e(id)}/cancelar`, json({}));

export const novaRotina = (): Rotina => ({
  id: "", nome: "", descricao: "", cor: "", icone: "clock", ativa: true,
  acao: { tipo: "prompt", projeto_id: "", texto: "", agente: "dev", fluxo_id: "", conversa: "" },
  quando: { frequencia: "diaria", horarios: ["09:00"], dias_semana: [1, 2, 3, 4, 5], datas: [], inicio: null, fim: null, max_execucoes: null },
  avisar_inicio: true, avisar_fim: true,
});

/** Pontos de partida da tela vazia: um clique e só falta escolher o projeto. */
type ModeloDeRotina = Omit<Partial<Rotina>, "acao" | "quando"> & { acao: Partial<Rotina["acao"]>; quando: Partial<Rotina["quando"]> };
export const MODELOS: { titulo: string; dica: string; rotina: ModeloDeRotina }[] = [
  { titulo: "Relatório do dia", dica: "Às 23:59, o que foi feito no dia chega no celular",
    rotina: { nome: "Relatório do dia", icone: "chart", acao: { tipo: "relatorio" }, quando: { frequencia: "diaria", horarios: ["23:59"] } } },
  { titulo: "Resumo da manhã", dica: "Todo dia útil às 8h: o que mudou no git e o que ficou pendente",
    rotina: { nome: "Resumo da manhã", icone: "sparkle", acao: { tipo: "prompt", texto: "Leia os commits e as mudanças não commitadas desde ontem e me dê um resumo curto do que mudou e do que ficou pendente." }, quando: { frequencia: "semanal", dias_semana: [1, 2, 3, 4, 5], horarios: ["08:00"] } } },
  { titulo: "Testes toda noite", dica: "Roda os testes às 22h e avisa se quebrou",
    rotina: { nome: "Testes toda noite", icone: "test", acao: { tipo: "comando", texto: "npm test" }, quando: { frequencia: "diaria", horarios: ["22:00"] } } },
  { titulo: "Revisão de sexta", dica: "Toda sexta às 17h: revisão do código da semana",
    rotina: { nome: "Revisão de sexta", icone: "eye", acao: { tipo: "prompt", agente: "revisor", texto: "Revise o código alterado nesta semana e liste os problemas mais importantes, do mais grave ao menos grave." }, quando: { frequencia: "semanal", dias_semana: [5], horarios: ["17:00"] } } },
];

export function aplicarModelo(m: ModeloDeRotina): Rotina {
  const base = novaRotina();
  return { ...base, ...m, acao: { ...base.acao, ...m.acao }, quando: { ...base.quando, ...m.quando } };
}

const NOMES_DA_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const DIAS_DA_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export const dataIso = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const deIso = (texto: string) => { const [a, m, d] = texto.split("-").map(Number); return new Date(a, m - 1, d).getTime(); };
export const dataCurta = (texto: string) => new Date(deIso(texto)).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });

/** "Seg, ter · 09:00 e 18:00 · até 30 jan" */
export function resumoDoQuando(q: Rotina["quando"]): string {
  const horas = [...q.horarios].sort();
  const horarios = horas.length > 1 ? `${horas.slice(0, -1).join(", ")} e ${horas[horas.length - 1]}` : horas[0] ?? "";
  const dias = q.frequencia === "diaria" ? "Todo dia"
    : q.frequencia === "semanal" ? ([1, 2, 3, 4, 5].every((d) => q.dias_semana.includes(d)) && q.dias_semana.length === 5 ? "Dias úteis"
      : q.dias_semana.length === 7 ? "Todo dia" : [...q.dias_semana].sort().map((d) => NOMES_DA_SEMANA[d]).join(", ").replace(/^./, (c) => c.toUpperCase()))
    : q.datas.length === 1 ? `Em ${dataCurta(q.datas[0])}` : `${q.datas.length} datas`;
  const prazo = q.max_execucoes ? ` · ${q.max_execucoes} vezes` : q.fim ? ` · até ${dataCurta(q.fim)}` : "";
  return `${dias} · ${horarios}${prazo}`;
}

/** As próximas `n` vezes, na hora local (a mesma regra do engine, para a prévia do editor). */
export function proximasVezes(r: Rotina, depois: number, n = 3): number[] {
  const q = r.quando;
  if (!r.ativa) return [];
  const restantes = q.max_execucoes ? Math.max(0, q.max_execucoes - (r.execucoes ?? 0)) : Infinity;
  const horas = q.horarios.map((h) => h.split(":").map(Number)).filter(([h, m]) => h < 24 && m < 60).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const datas = new Set(q.datas);
  const saida: number[] = [];
  const hoje = new Date(depois);
  for (let i = 0; i < 731 && saida.length < Math.min(n, restantes); i++) {
    const dia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + i);
    const iso = dataIso(dia.getTime());
    if ((q.inicio && iso < q.inicio) || (q.fim && iso > q.fim)) continue;
    const vale = q.frequencia === "diaria" || (q.frequencia === "semanal" && q.dias_semana.includes(dia.getDay())) || (q.frequencia === "datas" && datas.has(iso));
    if (!vale) continue;
    for (const [h, m] of horas) {
      const quando = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), h, m).getTime();
      if (quando > depois && saida.length < Math.min(n, restantes)) saida.push(quando);
    }
  }
  return saida;
}

/** "hoje 09:00", "amanhã 08:00", "seg, 12 jan 09:00" */
export function quandoLegivel(ms: number, agora = Date.now()): string {
  const d = new Date(ms);
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const dia = (t: number) => { const x = new Date(t); return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
  const diferenca = Math.round((dia(ms) - dia(agora)) / 86_400_000);
  if (diferenca === 0) return `hoje ${hora}`;
  if (diferenca === 1) return `amanhã ${hora}`;
  if (diferenca === -1) return `ontem ${hora}`;
  return `${d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" })} ${hora}`;
}

/** O que mudou entre duas leituras do histórico e merece aviso: começou, terminou, falhou. */
export function novidades(antes: Map<string, StatusDaExecucao> | null, lista: ExecucaoDeRotina[]): { titulo: string; corpo: string; tag: string }[] {
  if (!antes) return [];
  const avisos: { titulo: string; corpo: string; tag: string }[] = [];
  for (const e of lista) {
    const anterior = antes.get(e.id);
    if (anterior === e.status) continue;
    if (e.status === "rodando" && !anterior && e.avisar_inicio) avisos.push({ titulo: `Rotina iniciada: ${e.nome}`, corpo: e.manual ? "Rodando agora, a seu pedido." : "Rodando no horário marcado.", tag: `${e.id}-inicio` });
    if ((anterior === "rodando" || !anterior) && e.avisar_fim) {
      const corpo = (e.resumo || e.erro || "").slice(0, 180);
      if (e.status === "concluido") avisos.push({ titulo: `Rotina concluída: ${e.nome}`, corpo: corpo || "Terminou sem erro.", tag: `${e.id}-fim` });
      if (e.status === "falhou") avisos.push({ titulo: `Rotina falhou: ${e.nome}`, corpo: corpo || "Veja o histórico em Rotinas.", tag: `${e.id}-fim` });
    }
  }
  return avisos;
}
