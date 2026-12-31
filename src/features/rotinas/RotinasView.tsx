import { useCallback, useEffect, useMemo, useState, type ComponentType, type SVGProps } from "react";
import { Button, Input, SegmentedControl, Select, Textarea } from "../../components/ui";
import {
  BookIcon, BugIcon, CalendarIcon, ChartIcon, CheckIcon, CircuitIcon, ClockIcon, CloseIcon, EditIcon, EyeIcon, FireIcon,
  GitBranchIcon, ListIcon, MailIcon, PlayIcon, RobotIcon, SparkleIcon, StarIcon, StopIcon, TargetIcon, TerminalIcon, TestTubeIcon, TrashIcon,
} from "../../components/ui/PixelIcon";
import { request, type Conversation } from "../../mobile/api";
import { RodaDeNumeros } from "../roadmaps/RodaDeNumeros";
import { Calendario } from "../todo/SeletorDePrazo";
import { listarAgentes } from "../agentes/agentesService";
import { abrirConversaDoNo, listarFluxos } from "../fluxos/fluxosService";
import type { Agendado } from "../agente/AgenteNoOmni";
import {
  aplicarModelo, apagarRotina, cancelarExecucao, dataCurta, dataIso, DIAS_DA_SEMANA, listarExecucoes, listarRotinas, MODELOS, novaRotina,
  proximasVezes, quandoLegivel, resumoDoQuando, rodarRotina, salvarRotina, type ExecucaoDeRotina, type Rotina, type TipoDeAcao,
} from "./rotinas";
import "../todo/tarefas.css";
import "./rotinas.css";

type Icone = ComponentType<SVGProps<SVGSVGElement>>;
export const ICONES: Record<string, Icone> = {
  clock: ClockIcon, sparkle: SparkleIcon, test: TestTubeIcon, eye: EyeIcon, robot: RobotIcon, terminal: TerminalIcon, circuit: CircuitIcon,
  book: BookIcon, bug: BugIcon, chart: ChartIcon, mail: MailIcon, fire: FireIcon, target: TargetIcon, calendar: CalendarIcon, git: GitBranchIcon, star: StarIcon,
};
const TIPOS: { value: TipoDeAcao; label: string; dica: string }[] = [
  { value: "prompt", label: "Prompt", dica: "Um agente sem tela faz a tarefa na pasta do projeto" },
  { value: "comando", label: "Comando", dica: "Roda um comando (testes, build, script) na pasta do projeto" },
  { value: "fluxo", label: "Fluxo", dica: "Roda um fluxo de agentes salvo" },
  { value: "conversa", label: "Mensagem", dica: "Manda uma mensagem numa conversa aberta" },
  { value: "relatorio", label: "Relatório do dia", dica: "Junta os commits, as tarefas concluídas e as conversas do dia e manda para o celular. Não usa IA." },
];
const STATUS: Record<ExecucaoDeRotina["status"], string> = { rodando: "Rodando", concluido: "Concluída", falhou: "Falhou", cancelado: "Cancelada", pulada: "Pulada" };
type Aba = "rotinas" | "historico" | "agendados";
type Prazo = "sempre" | "ate" | "vezes";

const duracao = (e: ExecucaoDeRotina, agora: number) => {
  const s = Math.max(0, Math.round(((e.fim_ms ?? agora) - e.inicio_ms) / 1000));
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
};

function IconeDaRotina({ icone, grande }: { icone: string; grande?: boolean }) {
  const Icone = ICONES[icone] ?? ClockIcon;
  return <span className={`rot-icone${grande ? " is-grande" : ""}`} aria-hidden><Icone className="h-4 w-4" /></span>;
}

/**
 * Rotinas: prompt, comando, fluxo ou mensagem que o OMNI roda sozinho em horários marcados. O
 * engine é quem dispara (vale com a janela fechada); aqui ficam o editor, o histórico e os
 * agendamentos que o agente fez pelo MCP.
 */
/** "em 2h 14min", "em 3 dias". */
function falta(ms: number, agora: number): string {
  const min = Math.max(0, Math.round((ms - agora) / 60_000));
  if (min < 1) return "agora";
  if (min < 60) return `em ${min} min`;
  if (min < 24 * 60) return `em ${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}min` : ""}`;
  const dias = Math.round(min / (24 * 60));
  return `em ${dias} ${dias === 1 ? "dia" : "dias"}`;
}

/** Faixa do topo: quantas ligadas, a próxima a rodar e como foi hoje. */
function ResumoDasRotinas({ rotinas, execucoes, agora }: { rotinas: Rotina[]; execucoes: ExecucaoDeRotina[]; agora: number }) {
  const ligadas = rotinas.filter((r) => r.ativa);
  const proxima = ligadas.filter((r) => r.proxima_ms).sort((a, b) => a.proxima_ms! - b.proxima_ms!)[0];
  const meiaNoite = new Date(agora).setHours(0, 0, 0, 0);
  const hoje = execucoes.filter((e) => e.inicio_ms >= meiaNoite);
  const falhas = hoje.filter((e) => e.status === "falhou").length;
  return (
    <div className="rot-resumo">
      <div><span>Ligadas</span><strong>{ligadas.length}<small>/{rotinas.length}</small></strong></div>
      <div><span>Próxima</span><strong>{proxima ? proxima.nome : "—"}</strong>{proxima && <small>{quandoLegivel(proxima.proxima_ms!, agora)} · {falta(proxima.proxima_ms!, agora)}</small>}</div>
      <div><span>Hoje</span><strong>{hoje.length} {hoje.length === 1 ? "execução" : "execuções"}</strong>{falhas > 0 && <small className="is-falhou">{falhas} com falha</small>}</div>
    </div>
  );
}

export function RotinasView({ onClose, onAbrirSessao }: { onClose: () => void; onAbrirSessao?: (sessionId: string, titulo: string) => void }) {
  const [aba, setAba] = useState<Aba>("rotinas");
  const [rotinas, setRotinas] = useState<Rotina[] | null>(null);
  const [execucoes, setExecucoes] = useState<ExecucaoDeRotina[]>([]);
  const [agendados, setAgendados] = useState<Agendado[]>([]);
  const [editando, setEditando] = useState<Rotina | null>(null);
  const [apagando, setApagando] = useState<Rotina | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [filtro, setFiltro] = useState("");
  const [agora, setAgora] = useState(() => Date.now());

  const ler = useCallback(async () => {
    const [r, e, a] = await Promise.allSettled([listarRotinas(), listarExecucoes(), request<Agendado[]>("/agente/agendados")]);
    if (r.status === "fulfilled") setRotinas(r.value); else setRotinas((atual) => atual ?? []);
    if (e.status === "fulfilled") setExecucoes(e.value);
    if (a.status === "fulfilled") setAgendados(a.value);
    setAgora(Date.now());
  }, []);
  useEffect(() => {
    void ler();
    const timer = window.setInterval(() => void ler(), 5000);
    return () => window.clearInterval(timer);
  }, [ler]);

  const falhar = (motivo: unknown) => setErro(motivo instanceof Error ? motivo.message : String(motivo));
  const acao = (f: () => Promise<unknown>) => { setErro(null); void f().then(ler).catch(falhar); };
  const alternar = (r: Rotina) => acao(() => salvarRotina({ ...r, ativa: !r.ativa }));
  const futuros = agendados.filter((a) => a.estado === "agendado").sort((x, y) => x.quando_ms - y.quando_ms);
  const rodando = execucoes.filter((e) => e.status === "rodando").length;
  const ultimaDe = (id: string) => execucoes.find((e) => e.rotina_id === id);
  const historico = filtro ? execucoes.filter((e) => e.rotina_id === filtro) : execucoes;

  return (
    <div className="historico rot" aria-label="Rotinas">
      <header className="historico-topo glass">
        <span className="historico-topo-icone" aria-hidden><ClockIcon className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <h1 className="pixel-text text-text-primary text-sm">Rotinas</h1>
          <p className="text-text-secondary text-[11px]">O OMNI roda sozinho nos horários marcados, mesmo com a janela fechada, e avisa no PC e no celular quando começa e quando termina.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl grow={false} value={aba} onChange={setAba} options={[
            { value: "rotinas", label: `Rotinas · ${rotinas?.length ?? "–"}`, icon: <ClockIcon className="h-3.5 w-3.5" aria-hidden /> },
            { value: "historico", label: `Histórico${rodando ? ` · ${rodando} rodando` : ""}`, icon: <ListIcon className="h-3.5 w-3.5" aria-hidden /> },
            { value: "agendados", label: `Agendados · ${futuros.length}`, icon: <CalendarIcon className="h-3.5 w-3.5" aria-hidden /> },
          ]} />
          <Button size="sm" variant="primary" onClick={() => { setAba("rotinas"); setEditando(novaRotina()); }}>
            <ClockIcon className="h-3.5 w-3.5" aria-hidden />Nova rotina
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose} aria-label="Fechar rotinas"><CloseIcon className="h-3.5 w-3.5" aria-hidden />Fechar</Button>
        </div>
      </header>

      {erro && <p role="alert" className="rot-erro">{erro}</p>}

      {aba === "rotinas" && (
        <div className={`rot-corpo${editando ? " is-editando" : ""}`}>
          <section className="rot-painel glass" aria-label="Suas rotinas">
            {rotinas === null ? <p className="rot-dica">Carregando…</p> : rotinas.length === 0 ? (
              <div className="rot-vazio">
                <span className="historico-vazio-icone" aria-hidden><ClockIcon className="h-6 w-6" /></span>
                <p className="text-sm text-text-primary">Nenhuma rotina ainda.</p>
                <p className="rot-dica">Comece por um modelo e ajuste o que quiser:</p>
                <div className="rot-modelos">
                  {MODELOS.map((m) => (
                    <button key={m.titulo} type="button" className="rot-modelo glass" onClick={() => setEditando(aplicarModelo(m.rotina))}>
                      <IconeDaRotina icone={m.rotina.icone ?? "clock"} />
                      <b>{m.titulo}</b><span>{m.dica}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
              <ResumoDasRotinas rotinas={rotinas} execucoes={execucoes} agora={agora} />
              <ul className="rot-cartoes">
                {rotinas.map((r) => {
                  const ultima = ultimaDe(r.id);
                  const tipo = TIPOS.find((t) => t.value === r.acao.tipo)?.label;
                  return (
                    <li key={r.id} className={`rot-cartao${r.ativa ? "" : " is-desligada"}${editando?.id === r.id ? " is-aberta" : ""}`}>
                      <div className="rot-cartao-topo">
                        <IconeDaRotina icone={r.icone} grande />
                        <div className="min-w-0 flex-1">
                          <p className="rot-nome">{r.nome}</p>
                          <p className="rot-sub">{tipo} · {resumoDoQuando(r.quando)}</p>
                        </div>
                        <button type="button" role="switch" aria-checked={r.ativa} className="ext-chave" onClick={() => alternar(r)}
                          aria-label={`Ligar a rotina ${r.nome}`} title={r.ativa ? "Ligada: clique para pausar" : "Pausada: clique para ligar"}>
                          <span className="ext-chave-bolinha" />
                        </button>
                      </div>
                      {r.descricao && <p className="rot-descricao">{r.descricao}</p>}
                      <div className="rot-proxima">
                        <CalendarIcon className="h-4 w-4" aria-hidden />
                        {r.ativa && r.proxima_ms ? <>
                          <span className="rot-proxima-rotulo">Próxima</span>
                          <strong>{quandoLegivel(r.proxima_ms, agora)}</strong>
                          <span className="rot-proxima-falta">{falta(r.proxima_ms, agora)}</span>
                        </> : <span className="rot-proxima-rotulo">{r.ativa ? "Terminou o prazo" : "Pausada"}</span>}
                      </div>
                      <div className="rot-cartao-rodape">
                        <span className="rot-meta">
                          {ultima ? <span className={`rot-ponto is-${ultima.status}`} aria-hidden /> : null}
                          {ultima ? `Última: ${STATUS[ultima.status].toLowerCase()}` : "Ainda não rodou"}
                          {r.execucoes ? ` · ${r.execucoes}${r.quando.max_execucoes ? `/${r.quando.max_execucoes}` : ""} vezes` : ""}
                        </span>
                        <div className="rot-acoes">
                          <Button size="sm" variant="ghost" onClick={() => acao(() => rodarRotina(r.id).then(() => setAba("historico")))}><PlayIcon className="h-3.5 w-3.5" aria-hidden />Rodar</Button>
                          <Button size="sm" variant="ghost" onClick={() => setEditando(r)} aria-label={`Editar ${r.nome}`} title="Editar"><EditIcon className="h-3.5 w-3.5" aria-hidden /></Button>
                          <Button size="sm" variant="ghost" onClick={() => setApagando(r)} aria-label={`Apagar ${r.nome}`} title="Apagar"><TrashIcon className="h-3.5 w-3.5" aria-hidden /></Button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="rot-mais-modelos">
                <p className="rot-secao">Modelos prontos</p>
                <div className="rot-modelos is-compactos">
                  {MODELOS.filter((m) => !rotinas.some((r) => r.nome === m.rotina.nome)).map((m) => (
                    <button key={m.titulo} type="button" className="rot-modelo glass" onClick={() => setEditando(aplicarModelo(m.rotina))}>
                      <IconeDaRotina icone={m.rotina.icone ?? "clock"} />
                      <b>{m.titulo}</b><span>{m.dica}</span>
                    </button>
                  ))}
                </div>
              </div>
              </>
            )}
          </section>
          {editando && (
            <EditorDeRotina key={editando.id || "nova"} inicial={editando} agora={agora} onCancelar={() => setEditando(null)}
              onSalvar={async (r) => { await salvarRotina(r); setEditando(null); await ler(); }} />
          )}
        </div>
      )}

      {aba === "historico" && (
        <section className="rot-painel glass" aria-label="Histórico das rotinas">
          <div className="rot-filtro">
            <Select size="sm" value={filtro} onChange={setFiltro} aria-label="Filtrar por rotina"
              options={[{ value: "", label: "Todas as rotinas" }, ...(rotinas ?? []).map((r) => ({ value: r.id, label: r.nome }))]} />
            <span className="rot-dica">{historico.length} execuções</span>
          </div>
          {historico.length === 0 ? <p className="rot-dica">Nada rodou ainda.</p> : (
            <ol className="rot-linha">
              {historico.map((e) => (
                <li key={e.id} className={`rot-exec is-${e.status}`}>
                  <IconeDaRotina icone={e.icone} />
                  <div className="min-w-0 flex-1">
                    <p className="rot-exec-topo">
                      <b>{e.nome}</b>
                      <span className={`rot-selo is-${e.status}`}>{e.status === "rodando" ? <span className="rot-pulso" aria-hidden /> : null}{STATUS[e.status]}</span>
                      <span className="rot-sub">{quandoLegivel(e.inicio_ms, agora)}{e.status !== "pulada" ? ` · ${duracao(e, agora)}` : ""}{e.manual ? " · rodada à mão" : ""}</span>
                    </p>
                    {e.erro && <p className="rot-exec-erro">{e.erro}</p>}
                    {e.resumo && (
                      <details className="rot-resumo"><summary>O que saiu</summary><pre>{e.resumo}</pre></details>
                    )}
                  </div>
                  <div className="rot-acoes">
                    {e.status === "rodando" && <Button size="sm" variant="ghost" onClick={() => acao(() => cancelarExecucao(e.id))}><StopIcon className="h-3.5 w-3.5" aria-hidden />Parar</Button>}
                    {e.execucao && e.tipo === "prompt" && onAbrirSessao && e.status !== "rodando" && (
                      <Button size="sm" variant="ghost" onClick={() => acao(async () => { const s = await abrirConversaDoNo(e.execucao!, "agente"); onAbrirSessao(s.session_id, s.name); })}>
                        Continuar na conversa
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {aba === "agendados" && (
        <section className="rot-painel glass" aria-label="Mensagens agendadas pelo agente">
          <p className="rot-dica">Mensagens que um agente agendou pelo OMNI (“amanhã às 8h rode os testes”). Na hora, entram na conversa que agendou.</p>
          {agendados.length === 0 ? <p className="rot-dica">Nada agendado.</p> : (
            <ol className="rot-linha">
              {[...futuros, ...agendados.filter((a) => a.estado !== "agendado")].slice(0, 60).map((a) => (
                <li key={a.id} className={`rot-exec is-${a.estado === "enviado" ? "concluido" : a.estado === "falhou" ? "falhou" : a.estado === "cancelado" ? "cancelado" : "rodando"}`}>
                  <IconeDaRotina icone="calendar" />
                  <div className="min-w-0 flex-1">
                    <p className="rot-exec-topo"><b>{quandoLegivel(a.quando_ms, agora)}</b><span className="rot-selo">{({ agendado: "Agendado", enviado: "Enviado", falhou: "Falhou", cancelado: "Cancelado" } as const)[a.estado]}</span>{a.titulo && <span className="rot-sub">{a.titulo}</span>}</p>
                    <p className="rot-descricao">{a.texto}</p>
                    {a.erro && <p className="rot-exec-erro">{a.erro}</p>}
                  </div>
                  {a.estado === "agendado" && (
                    <div className="rot-acoes"><Button size="sm" variant="ghost" onClick={() => acao(() => request(`/agente/agendados/${encodeURIComponent(a.id)}/cancelar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }))}>Cancelar</Button></div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {apagando && (
        <div className="modal-fundo" onMouseDown={(e) => { if (e.target === e.currentTarget) setApagando(null); }}>
          <div className="modal modal-sm" role="dialog" aria-modal="true" aria-label="Apagar rotina">
            <div className="rot-confirmar">
              <p>Apagar a rotina <b>{apagando.nome}</b>? O histórico dela continua.</p>
              <div className="rot-acoes">
                <Button size="sm" variant="ghost" onClick={() => setApagando(null)}>Voltar</Button>
                <Button size="sm" variant="danger" onClick={() => { const id = apagando.id; setApagando(null); if (editando?.id === id) setEditando(null); acao(() => apagarRotina(id)); }}>Apagar</Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface Opcoes { projetos: { id: string; name: string; path: string }[]; conversas: Conversation[]; agentes: string[]; fluxos: { id: string; nome: string }[] }

function EditorDeRotina({ inicial, agora, onSalvar, onCancelar }: { inicial: Rotina; agora: number; onSalvar: (r: Rotina) => Promise<void>; onCancelar: () => void }) {
  const [r, setR] = useState<Rotina>(inicial);
  const [opcoes, setOpcoes] = useState<Opcoes>({ projetos: [], conversas: [], agentes: ["dev"], fluxos: [] });
  const [hora, setHora] = useState(9);
  const [minuto, setMinuto] = useState(0);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [prazo, setPrazo] = useState<Prazo>(inicial.quando.max_execucoes ? "vezes" : inicial.quando.fim ? "ate" : "sempre");
  const hoje = useMemo(() => { const d = new Date(agora); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }, [agora]);
  const projeto = opcoes.projetos.find((p) => p.id === r.acao.projeto_id);
  const mudar = (parte: Partial<Rotina>) => setR((atual) => ({ ...atual, ...parte }));
  const mudarAcao = (parte: Partial<Rotina["acao"]>) => setR((atual) => ({ ...atual, acao: { ...atual.acao, ...parte } }));
  const mudarQuando = (parte: Partial<Rotina["quando"]>) => setR((atual) => ({ ...atual, quando: { ...atual.quando, ...parte } }));

  useEffect(() => {
    void request<{ projects: Opcoes["projetos"] }>("/projetos").then((c) => setOpcoes((o) => ({ ...o, projetos: c.projects.filter((p) => p.path) }))).catch(() => undefined);
    void request<Conversation[]>("/conversas").then((lista) => setOpcoes((o) => ({ ...o, conversas: lista.filter((c) => !c.hidden).sort((a, b) => (b.updated_at_ms ?? 0) - (a.updated_at_ms ?? 0)).slice(0, 60) }))).catch(() => undefined);
  }, []);
  useEffect(() => {
    const caminho = projeto?.path ?? null;
    void listarAgentes(caminho).then((lista) => setOpcoes((o) => ({ ...o, agentes: [...new Set(lista.map((a) => a.name))] }))).catch(() => undefined);
    void listarFluxos(caminho).then((lista) => setOpcoes((o) => ({ ...o, fluxos: lista.map((f) => ({ id: f.id, nome: f.nome })) }))).catch(() => undefined);
  }, [projeto?.path]);

  const q = r.quando;
  const adicionarHorario = () => {
    const h = `${String(hora).padStart(2, "0")}:${String(minuto).padStart(2, "0")}`;
    if (!q.horarios.includes(h)) mudarQuando({ horarios: [...q.horarios, h].sort() });
  };
  const alternarData = (ms: number) => {
    const iso = dataIso(ms);
    mudarQuando({ datas: q.datas.includes(iso) ? q.datas.filter((d) => d !== iso) : [...q.datas, iso].sort() });
  };
  const escolherPrazo = (p: Prazo) => {
    setPrazo(p);
    mudarQuando({ fim: p === "ate" ? (q.fim ?? dataIso(hoje + 30 * 86_400_000)) : null, max_execucoes: p === "vezes" ? (q.max_execucoes ?? 5) : null });
  };
  const proximas = proximasVezes(r, agora, 4);
  const marcadosDatas = q.datas.map((d) => { const [a, m, dia] = d.split("-").map(Number); return new Date(a, m - 1, dia).getTime(); });
  const fimMs = q.fim ? (() => { const [a, m, dia] = q.fim.split("-").map(Number); return new Date(a, m - 1, dia).getTime(); })() : hoje;

  async function salvar() {
    setSalvando(true); setErro(null);
    try { await onSalvar(r); } catch (motivo) { setErro(motivo instanceof Error ? motivo.message : String(motivo)); } finally { setSalvando(false); }
  }

  return (
    <section className="rot-editor glass" aria-label={r.id ? `Editar ${r.nome}` : "Nova rotina"}>
      <header className="rot-editor-topo">
        <IconeDaRotina icone={r.icone} grande />
        <Input value={r.nome} onChange={(e) => mudar({ nome: e.target.value })} placeholder="Nome da rotina" aria-label="Nome da rotina" maxLength={80} className="flex-1" />
        <Button size="sm" variant="ghost" onClick={onCancelar} aria-label="Fechar editor"><CloseIcon className="h-3.5 w-3.5" aria-hidden /></Button>
      </header>
      <div className="rot-editor-rolagem">
        <Input value={r.descricao} onChange={(e) => mudar({ descricao: e.target.value })} placeholder="Descrição (opcional)" aria-label="Descrição" size="sm" />

        <fieldset className="rot-bloco">
          <legend>Ícone</legend>
          <div className="rot-icones" role="radiogroup" aria-label="Ícone">
            {Object.entries(ICONES).map(([nome, Icone]) => (
              <button key={nome} type="button" role="radio" aria-checked={r.icone === nome} aria-label={`Ícone ${nome}`} className="rot-icone-opcao" onClick={() => mudar({ icone: nome })}>
                <Icone className="h-4 w-4" aria-hidden />
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="rot-bloco">
          <legend>O que faz</legend>
          <SegmentedControl value={r.acao.tipo} onChange={(tipo) => mudarAcao({ tipo })} options={TIPOS.map((t) => ({ value: t.value, label: t.label, title: t.dica }))} />
          <p className="rot-dica">{TIPOS.find((t) => t.value === r.acao.tipo)?.dica}</p>
          {r.acao.tipo === "relatorio" ? null : r.acao.tipo === "conversa" ? (
            <Select value={r.acao.conversa} onChange={(conversa) => mudarAcao({ conversa })} placeholder="Escolha a conversa" searchable aria-label="Conversa"
              options={opcoes.conversas.map((c) => ({ value: c.id, label: c.title, hint: c.state ? "aberta" : "fechada: precisa estar aberta na hora" }))} />
          ) : (
            <Select value={r.acao.projeto_id} onChange={(projeto_id) => mudarAcao({ projeto_id })} placeholder="Escolha o projeto" searchable aria-label="Projeto"
              options={opcoes.projetos.map((p) => ({ value: p.id, label: p.name, hint: p.path }))} />
          )}
          {r.acao.tipo === "prompt" && (
            <Select value={r.acao.agente || "dev"} onChange={(agente) => mudarAcao({ agente })} aria-label="Modelo de agente"
              options={opcoes.agentes.map((a) => ({ value: a, label: `Agente: ${a}` }))} />
          )}
          {r.acao.tipo === "fluxo" && (
            <Select value={r.acao.fluxo_id} onChange={(fluxo_id) => mudarAcao({ fluxo_id })} placeholder={projeto ? "Escolha o fluxo" : "Escolha o projeto antes"} aria-label="Fluxo"
              options={opcoes.fluxos.map((f) => ({ value: f.id, label: f.nome }))} />
          )}
          {r.acao.tipo !== "relatorio" && <Textarea value={r.acao.texto} onChange={(e) => mudarAcao({ texto: e.target.value })} rows={r.acao.tipo === "comando" ? 2 : 5}
            aria-label="Texto da rotina" className={r.acao.tipo === "comando" ? "font-mono" : undefined}
            placeholder={r.acao.tipo === "comando" ? "npm test" : r.acao.tipo === "fluxo" ? "Tarefa para o fluxo (opcional)" : "O que o agente deve fazer"} />}
        </fieldset>

        <fieldset className="rot-bloco">
          <legend>Quando</legend>
          <SegmentedControl value={q.frequencia} onChange={(frequencia) => mudarQuando({ frequencia })}
            options={[{ value: "diaria", label: "Todo dia" }, { value: "semanal", label: "Dias da semana" }, { value: "datas", label: "Datas certas" }]} />
          {q.frequencia === "semanal" && (
            <div className="rot-semana" role="group" aria-label="Dias da semana">
              {DIAS_DA_SEMANA.map((nome, dia) => (
                <button key={nome} type="button" aria-pressed={q.dias_semana.includes(dia)} className="rot-dia"
                  onClick={() => mudarQuando({ dias_semana: q.dias_semana.includes(dia) ? q.dias_semana.filter((d) => d !== dia) : [...q.dias_semana, dia].sort() })}>{nome}</button>
              ))}
              <button type="button" className="rot-atalho" onClick={() => mudarQuando({ dias_semana: [1, 2, 3, 4, 5] })}>Dias úteis</button>
              <button type="button" className="rot-atalho" onClick={() => mudarQuando({ dias_semana: [0, 6] })}>Fim de semana</button>
            </div>
          )}
          {q.frequencia === "datas" && (
            <div className="rot-datas">
              <Calendario dia={marcadosDatas[0] ?? hoje} hoje={hoje} marcados={marcadosDatas} onDia={alternarData} />
              <div className="rot-chips">{q.datas.length === 0 ? <span className="rot-dica">Clique nos dias.</span> : q.datas.map((d) => (
                <button key={d} type="button" className="rot-chip" onClick={() => mudarQuando({ datas: q.datas.filter((x) => x !== d) })} aria-label={`Tirar ${dataCurta(d)}`}>{dataCurta(d)}<CloseIcon className="h-3 w-3" aria-hidden /></button>
              ))}</div>
            </div>
          )}
          <div className="rot-horarios">
            <div className="rot-rodas">
              <RodaDeNumeros valor={hora} min={0} max={23} rotulo="Hora" onChange={setHora} />
              <span className="rot-doispontos" aria-hidden>:</span>
              <RodaDeNumeros valor={minuto} min={0} max={59} rotulo="Minuto" digitavel onChange={setMinuto} />
              <Button size="sm" variant="glass" onClick={adicionarHorario}>Adicionar horário</Button>
            </div>
            <div className="rot-chips" aria-label="Horários">
              {q.horarios.map((h) => (
                <button key={h} type="button" className="rot-chip is-hora" onClick={() => mudarQuando({ horarios: q.horarios.filter((x) => x !== h) })} aria-label={`Tirar ${h}`} disabled={q.horarios.length === 1}>
                  {h}{q.horarios.length > 1 && <CloseIcon className="h-3 w-3" aria-hidden />}
                </button>
              ))}
            </div>
          </div>
        </fieldset>

        <fieldset className="rot-bloco">
          <legend>Duração</legend>
          <SegmentedControl value={prazo} onChange={escolherPrazo}
            options={[{ value: "sempre", label: "Sem fim" }, { value: "ate", label: "Até uma data" }, { value: "vezes", label: "Número de vezes" }]} />
          {prazo === "ate" && <Calendario dia={fimMs} hoje={hoje} onDia={(ms) => mudarQuando({ fim: dataIso(ms) })} />}
          {prazo === "vezes" && (
            <div className="rot-rodas">
              <RodaDeNumeros valor={q.max_execucoes ?? 5} min={1} max={365} rotulo="Vezes" sufixo="vezes" digitavel onChange={(n) => mudarQuando({ max_execucoes: n })} />
              {r.execucoes ? <span className="rot-dica">Já rodou {r.execucoes} vezes.</span> : null}
            </div>
          )}
        </fieldset>

        <fieldset className="rot-bloco">
          <legend>Avisos no PC e no celular</legend>
          <label className="rot-marcar"><input type="checkbox" checked={r.avisar_inicio} onChange={(e) => mudar({ avisar_inicio: e.target.checked })} /><CheckIcon className="h-3 w-3" aria-hidden />Quando começar</label>
          <label className="rot-marcar"><input type="checkbox" checked={r.avisar_fim} onChange={(e) => mudar({ avisar_fim: e.target.checked })} /><CheckIcon className="h-3 w-3" aria-hidden />Quando terminar (ou falhar)</label>
        </fieldset>

        <div className="rot-previa" aria-live="polite">
          <b>{resumoDoQuando(q)}</b>
          {proximas.length ? <span>Próximas: {proximas.map((ms) => quandoLegivel(ms, agora)).join(" · ")}</span> : <span>Nenhuma vez futura com essas regras.</span>}
        </div>
      </div>
      {erro && <p role="alert" className="rot-erro">{erro}</p>}
      <footer className="rot-editor-rodape">
        <label className="rot-marcar"><input type="checkbox" checked={r.ativa} onChange={(e) => mudar({ ativa: e.target.checked })} /><CheckIcon className="h-3 w-3" aria-hidden />Ligada</label>
        <Button size="sm" variant="ghost" onClick={onCancelar}>Cancelar</Button>
        <Button size="sm" variant="primary" onClick={() => void salvar()} disabled={salvando}>{salvando ? "Salvando…" : r.id ? "Salvar" : "Criar rotina"}</Button>
      </footer>
    </section>
  );
}
