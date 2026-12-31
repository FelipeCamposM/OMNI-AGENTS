import { invoke } from "@tauri-apps/api/core";
import { engineApi } from "../terminal/terminalService";
import { comProjeto, dentroDoApp, peloEngine } from "../../lib/dentroDoApp";

export type TipoDeNo = "entrada" | "agente" | "condicao" | "aprovacao" | "sala" | "pr" | "comando" | "juntar" | "fim";

export interface NoDoFluxo {
  id: string;
  tipo: TipoDeNo;
  titulo: string;
  agente?: string;
  config: Record<string, unknown>;
  x: number;
  y: number;
}
export interface Conexao { de: string; para: string; saida?: string }
export interface Fluxo {
  id: string; nome: string; descricao: string; nos: NoDoFluxo[]; conexoes: Conexao[];
  /** Roda direto na pasta do projeto, sem worktree (leva o que não foi commitado; mexe nos seus arquivos). */
  na_pasta_do_projeto?: boolean;
}
export interface FluxoSalvo extends Fluxo { escopo: "global" | "projeto"; caminho: string }

export type StatusDoNo = "pendente" | "rodando" | "concluido" | "falhou" | "pausado" | "aguardando";
export interface EstadoDoNo {
  status: StatusDoNo; voltas: number; inicio_ms: number; fim_ms: number; saida: string;
  session_id: string | null; custo_usd: number; erro: string | null; cli: string | null; conta: string | null; caminho: string | null;
  /** O que o agente está fazendo agora (última ação ou fala). */
  atividade?: string; modelo?: string | null; esforco?: string | null;
}
export type StatusDaExecucao = "rodando" | "pausado" | "aguardando" | "concluido" | "falhou" | "cancelado";
export interface Execucao {
  id: string; fluxo: Fluxo; projeto: string; projeto_id: string; entrada: string; pasta: string;
  branch: string | null; base: string | null; status: StatusDaExecucao; erro: string | null;
  criado_ms: number; atualizado_ms: number; nos: Record<string, EstadoDoNo>; pr_url: string | null; custo_usd: number;
}
export interface ResumoDaExecucao {
  id: string; fluxo: string; fluxo_id: string; projeto: string; projeto_id: string; entrada: string;
  status: StatusDaExecucao; criado_ms: number; atualizado_ms: number; pr_url: string | null; custo_usd: number; erro: string | null;
}
export interface ItemDoHistorico { kind: "text" | "tool" | "command" | "notice"; role: string; text: string; tool?: string }

/** Saídas de cada tipo, na ordem em que aparecem no nó ("" = a saída normal). */
export const SAIDAS: Record<TipoDeNo, string[]> = {
  entrada: [""], agente: [""], sala: [""], pr: [""], juntar: [""], fim: [],
  condicao: ["sim", "nao", "esgotado"], comando: ["sim", "nao", "esgotado"], aprovacao: ["sim", "nao"],
};

export const TIPOS: { tipo: TipoDeNo; nome: string; dica: string }[] = [
  { tipo: "agente", nome: "Agente", dica: "Um modelo de agente trabalhando sem tela" },
  { tipo: "condicao", nome: "Condição", dica: "Desvia pelo veredito da etapa anterior (aprovado/reprovado), com limite de voltas" },
  { tipo: "aprovacao", nome: "Aprovação", dica: "Para e espera você aprovar — no PC, na web ou no celular" },
  { tipo: "sala", nome: "Time", dica: "Agentes conversando em rodadas até o consenso; sai uma ata" },
  { tipo: "pr", nome: "Pull request", dica: "Commit, push e gh pr create no branch da execução" },
  { tipo: "comando", nome: "Comando", dica: "Roda um comando (testes, build, script): deu certo → sim; falhou → não" },
  { tipo: "juntar", nome: "Juntar", dica: "Espera todos os ramos paralelos que chegam nele e junta as saídas" },
  { tipo: "fim", nome: "Fim", dica: "Termina o fluxo" },
];

export const listarFluxos = (projectPath: string | null) => dentroDoApp() ? invoke<FluxoSalvo[]>("fluxos_listar", { projectPath }) : peloEngine<FluxoSalvo[]>(comProjeto("/fluxos", projectPath));
export const salvarFluxo = (escopo: "global" | "projeto", projectPath: string | null, fluxo: Fluxo, idAnterior?: string) =>
  dentroDoApp() ? invoke<string>("fluxos_salvar", { escopo, projectPath, fluxo, idAnterior: idAnterior ?? null })
    : peloEngine<string>("/fluxos/salvar", { escopo, projeto: projectPath, fluxo, id_anterior: idAnterior ?? null });
export const apagarFluxo = (escopo: "global" | "projeto", projectPath: string | null, id: string) =>
  dentroDoApp() ? invoke<void>("fluxos_apagar", { escopo, projectPath, id }) : peloEngine<void>("/fluxos/apagar", { escopo, projeto: projectPath, id });
export const validarFluxo = (fluxo: Fluxo) => dentroDoApp() ? invoke<void>("fluxos_validar", { fluxo }) : peloEngine<void>("/fluxos/validar", { fluxo });

/** As rotas do executor, pelo protocolo local do engine (as mesmas que a web e o celular usam). */
async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!dentroDoApp()) return peloEngine<T>(path, method === "GET" ? undefined : body ?? {});
  const r = await engineApi(method, path, body === undefined ? null : JSON.stringify(body), { headers: [["Content-Type", "application/json"]] });
  const dados = r.body ? JSON.parse(r.body) : null;
  if (r.status >= 400) throw new Error(dados?.error ?? `Falha HTTP ${r.status}`);
  return dados as T;
}
const e = encodeURIComponent;
export const listarExecucoes = () => api<ResumoDaExecucao[]>("GET", "/fluxos/execucoes");
export const iniciarExecucao = (fluxo: Fluxo, projetoId: string, entrada: string) => api<Execucao>("POST", "/fluxos/execucoes", { fluxo, projeto_id: projetoId, entrada });
export const obterExecucao = (id: string) => api<Execucao>("GET", `/fluxos/execucoes/${e(id)}`);
export const acaoNaExecucao = (id: string, acao: "pausar" | "retomar" | "cancelar") => api<{ ok: boolean }>("POST", `/fluxos/execucoes/${e(id)}/${acao}`);
export const historicoDoNo = (id: string, no: string) => api<ItemDoHistorico[]>("GET", `/fluxos/execucoes/${e(id)}/nos/${e(no)}/historico`);
export const aprovarNo = (id: string, no: string, sim: boolean) => api<{ ok: boolean }>("POST", `/fluxos/execucoes/${e(id)}/nos/${e(no)}/aprovar`, { sim });
export const abrirConversaDoNo = (id: string, no: string) => api<{ session_id: string; name: string }>("POST", `/fluxos/execucoes/${e(id)}/nos/${e(no)}/conversa`);

/** O que a IA devolve ao montar um fluxo: o grafo e, se faltou algum papel, agentes novos. */
export interface FluxoGerado { fluxo: Fluxo; agentes_novos: import("../agentes/agentesService").ModeloDeAgente[] }
/** Leva uns 30–90 s: o Claude monta o fluxo inteiro (e corrige uma vez se o JSON vier errado). */
export const criarFluxoComIa = (descricao: string, projectPath: string | null) =>
  dentroDoApp() ? invoke<FluxoGerado>("fluxos_criar_com_ia", { descricao, projectPath }) : peloEngine<FluxoGerado>("/fluxos/criar-com-ia", { descricao, projeto: projectPath }, 320_000);

/** "Basear numa conversa": as do projeto aberto (todas, sem projeto), mais recentes primeiro. */
export function conversasDoProjeto(
  conversas: { id: string; title: string; project_id: string; updated_at_ms?: number; hidden?: boolean }[],
  projetos: { id: string; path: string }[], projectPath: string | null,
) {
  const norma = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const id = projectPath ? projetos.find((p) => norma(p.path) === norma(projectPath))?.id : undefined;
  return conversas.filter((c) => !c.hidden && (!projectPath || c.project_id === id))
    .sort((a, b) => (b.updated_at_ms ?? 0) - (a.updated_at_ms ?? 0)).slice(0, 40);
}
export const listarConversasParaFluxo = async (projectPath: string | null) => {
  const [conversas, catalogo] = await Promise.all([
    api<Parameters<typeof conversasDoProjeto>[0]>("GET", "/conversas"), api<{ projects: { id: string; path: string }[] }>("GET", "/projetos"),
  ]);
  return conversasDoProjeto(conversas, catalogo.projects, projectPath);
};
/** O mesmo pacote do "Exportar para outro agente" (sem segredos), como referência para a IA. */
export const pedidoComConversa = async (texto: string, conversaId: string) => {
  const { markdown } = await api<{ markdown: string }>("GET", `/conversas/${e(conversaId)}/exportar`);
  return `${texto.trim() || "Transforme o que foi feito nesta conversa num fluxo reutilizável."}\n\n## Conversa de referência\n\n${markdown}`;
};

/** Aceita o JSON de um fluxo (`{id, nome, nos, conexoes}`) ou o formato da IA (`{fluxo, agentes_novos}`). */
export function lerJsonDeFluxo(texto: string): FluxoGerado {
  const limpo = texto.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const valor = JSON.parse(limpo);
  const fluxo = valor?.fluxo ?? valor;
  if (!fluxo || !Array.isArray(fluxo.nos) || !Array.isArray(fluxo.conexoes)) throw new Error("O JSON não tem nos e conexoes de um fluxo");
  const nos = fluxo.nos.map((n: Partial<NoDoFluxo>) => ({ titulo: "", config: {}, x: 0, y: 0, ...n }));
  return { fluxo: { id: String(fluxo.id ?? ""), nome: String(fluxo.nome ?? "Fluxo importado"), descricao: String(fluxo.descricao ?? ""), nos, conexoes: fluxo.conexoes }, agentes_novos: Array.isArray(valor?.agentes_novos) ? valor.agentes_novos : [] };
}

/** A ordem em que as etapas acontecem no caminho feliz (sai pela saída normal ou por "sim"), para
 *  o cartão "o que vai acontecer". */
export function etapasDoFluxo(f: Fluxo): NoDoFluxo[] {
  const ordem: NoDoFluxo[] = [];
  const vistos = new Set<string>();
  let atual = f.nos.find((n) => n.tipo === "entrada");
  while (atual && !vistos.has(atual.id)) {
    vistos.add(atual.id);
    ordem.push(atual);
    const saida = f.conexoes.find((c) => c.de === atual!.id && (!c.saida || c.saida === "sim"));
    atual = saida ? f.nos.find((n) => n.id === saida.para) : undefined;
  }
  return ordem;
}

export const fluxoVazio = (): Fluxo => ({
  id: "", nome: "Novo fluxo", descricao: "",
  nos: [{ id: "entrada", tipo: "entrada", titulo: "Tarefa", config: {}, x: 0, y: 120 }, { id: "fim", tipo: "fim", titulo: "Fim", config: {}, x: 560, y: 120 }],
  conexoes: [],
});

/** Ponto de partida do "Novo fluxo": os desenhos mais comuns, com os agentes do kit (dev, qa, revisor…). */
export interface ModeloDeFluxo { id: string; nome: string; dica: string; fluxo: () => Fluxo }
const no = (id: string, tipo: TipoDeNo, titulo: string, coluna: number, linha = 0, extra: Partial<NoDoFluxo> = {}): NoDoFluxo =>
  ({ id, tipo, titulo, config: {}, x: coluna * 280, y: 120 + linha * 180, ...extra });
const modelo = (nome: string, descricao: string, nos: NoDoFluxo[], conexoes: Conexao[]): Fluxo => ({ id: "", nome, descricao, nos, conexoes });
export const MODELOS_DE_FLUXO: ModeloDeFluxo[] = [
  { id: "qa", nome: "Dev com QA em loop", dica: "O dev faz, o QA testa e devolve até aprovar (até 3 voltas).", fluxo: () => modelo("Dev com QA em loop", "O dev implementa; o QA testa e devolve até aprovar.", [
    no("entrada", "entrada", "Tarefa", 0), no("dev", "agente", "Implementar", 1, 0, { agente: "dev" }), no("qa", "agente", "Testar", 2, 0, { agente: "qa" }),
    no("aprovou", "condicao", "QA aprovou?", 3, 0, { config: { max_voltas: 3 } }), no("fim", "fim", "Fim", 4),
  ], [{ de: "entrada", para: "dev" }, { de: "dev", para: "qa" }, { de: "qa", para: "aprovou" }, { de: "aprovou", para: "fim", saida: "sim" }, { de: "aprovou", para: "dev", saida: "nao" }, { de: "aprovou", para: "fim", saida: "esgotado" }]) },
  { id: "testes", nome: "Testes até passar", dica: "O dev corrige e um comando (npm test) confere, em loop.", fluxo: () => modelo("Testes até passar", "O dev corrige até o comando de testes passar.", [
    no("entrada", "entrada", "Tarefa", 0), no("dev", "agente", "Corrigir", 1, 0, { agente: "dev" }),
    no("testes", "comando", "Rodar os testes", 2, 0, { config: { comando: "npm test", max_voltas: 3 } }), no("fim", "fim", "Fim", 3),
  ], [{ de: "entrada", para: "dev" }, { de: "dev", para: "testes" }, { de: "testes", para: "fim", saida: "sim" }, { de: "testes", para: "dev", saida: "nao" }, { de: "testes", para: "fim", saida: "esgotado" }]) },
  { id: "pr", nome: "Revisão e pull request", dica: "Dev, revisor em loop, sua aprovação e o PR no GitHub.", fluxo: () => modelo("Revisão e pull request", "Dev implementa, revisor confere, você aprova e sai o PR.", [
    no("entrada", "entrada", "Tarefa", 0), no("dev", "agente", "Implementar", 1, 0, { agente: "dev" }), no("revisor", "agente", "Revisar", 2, 0, { agente: "revisor" }),
    no("aprovou", "condicao", "Revisor aprovou?", 3, 0, { config: { max_voltas: 3 } }), no("ok", "aprovacao", "Abrir o PR?", 4, 0, { config: { pergunta: "Abrir o pull request?" } }),
    no("pr", "pr", "Pull request", 5), no("fim", "fim", "Fim", 6, 1),
  ], [{ de: "entrada", para: "dev" }, { de: "dev", para: "revisor" }, { de: "revisor", para: "aprovou" }, { de: "aprovou", para: "ok", saida: "sim" }, { de: "aprovou", para: "dev", saida: "nao" },
    { de: "aprovou", para: "fim", saida: "esgotado" }, { de: "ok", para: "pr", saida: "sim" }, { de: "ok", para: "fim", saida: "nao" }, { de: "pr", para: "fim" }]) },
  { id: "time", nome: "Reunião do time", dica: "Arquiteto, dev e QA discutem até o consenso; sai uma ata.", fluxo: () => modelo("Reunião do time", "Os agentes discutem a tarefa em rodadas e escrevem uma ata.", [
    no("entrada", "entrada", "Tarefa", 0), no("time", "sala", "Discutir", 1, 0, { config: { participantes: ["arquiteto", "dev", "qa"], rodadas: 3, objetivo: "{{entrada}}" } }), no("fim", "fim", "Fim", 2),
  ], [{ de: "entrada", para: "time" }, { de: "time", para: "fim" }]) },
];
