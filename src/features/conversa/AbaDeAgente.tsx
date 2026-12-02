import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, actionKey, request, type Timeline, type Conversation } from "../../mobile/api";
import { AjustesDaConversa, podeReabrir, type Ajustes } from "../../mobile/AjustesDaConversa";
import { usePoll } from "../../mobile/usePoll";
import { CheckIcon, ChatIcon, TerminalIcon } from "../../components/ui/PixelIcon";
import { AgentIcon } from "../../components/ui/AgentIcon";
import { EtiquetaDoStatus, statusDaConversa } from "../../components/ConversaStatus";
import type { TerminalSession } from "../terminal/terminalService";
import { EVENTO_ANEXAR, EVENTO_ARRASTANDO, tipoPelaExtensao } from "../../mobile/anexos";
import { ConversationDetail } from "../../mobile/MobileApp";
import { listTerminalSessions } from "../terminal/terminalService";
import { useSessionProvider } from "../terminal/sessionProviders";
import { GitBranchStatus } from "../git/GitBranchStatus";
import { SimboloDoProjeto } from "../../components/EscolherIcone";
import { useProjetoDaPasta } from "../projects/projetosContext";
import { baseName } from "../files/filesService";
import { NOME_DO_AGENTE, temConversa } from "../../mobile/api";
import type { AgentView } from "../../types/settings";
import "../../mobile/mobile.css";
import "../../web/web.css";

/**
 * Aba de agente no modo escolhido em Configurações → Aparência → Agentes.
 *
 * O terminal fica **sempre montado**, por baixo da conversa: é ele que roda o failover de conta,
 * responde as perguntas que o ConPTY faz ao abrir e mantém o tamanho da PTY. Desmontar o xterm no
 * modo Conversa quebraria os três. A conversa é uma camada por cima, e "Terminal" só a esconde.
 */
export function AbaDeAgente({
  agentView,
  sessionId,
  children,
}: {
  agentView: AgentView;
  sessionId: string | null;
  /** O `TerminalPane` da aba. */
  children: ReactNode;
}) {
  const [verTerminal, setVerTerminal] = useState(agentView === "terminal");
  useEffect(() => setVerTerminal(agentView === "terminal"), [agentView]);

  // Sem sessão ainda (escolhendo o agente, abrindo): o terminal mostra o lançador. Agente sem
  // visão de conversa (Cursor) fica sempre no terminal — antes a aba parecia vazia e travada.
  const provider = useSessionProvider(sessionId ?? undefined);
  const conversa = agentView === "conversa" && sessionId !== null && temConversa(provider);
  const chatNaTela = conversa && !verTerminal;
  // Aberta uma vez, a conversa fica montada (só some): voltar do terminal não recarrega, não pisca
  // "Abrindo a conversa…" e não perde a rolagem. A troca vira um fade cruzado (`.aba-camada`).
  const [chatMontado, setChatMontado] = useState(false);
  useEffect(() => { if (chatNaTela) setChatMontado(true); }, [chatNaTela]);
  useEffect(() => setChatMontado(false), [sessionId]);

  return (
    <div className="relative flex h-full flex-col">
      {/* Terminal na tela e sessão aberta: a faixa com conta/modelo/esforço (e, no modo Conversa,
          o caminho de volta). Faixa e não botão flutuante: nada fica por cima do texto da CLI. */}
      {sessionId !== null && !chatNaTela && (
        <FaixaDoTerminal sessionId={sessionId}
          abas={conversa ? <AbasDoAgente vendo="terminal" onTrocar={(aba) => setVerTerminal(aba === "terminal")} /> : null} />
      )}
      {/* `invisible`, não desmontado nem `display: none`: o xterm continua com tamanho de verdade
          (a PTY não encolhe) e o failover segue rodando — mas nada dele aparece por trás da
          conversa, e elemento invisível não recebe foco, então nenhuma tecla cai no terminal. */}
      <div className={`aba-camada aba-camada-terminal min-h-0 flex-1${chatNaTela ? " invisible" : ""}`} aria-hidden={chatNaTela || undefined}>
        {children}
      </div>
      {conversa && (chatNaTela || chatMontado) && (
        <ChatDaSessao sessionId={sessionId} oculta={!chatNaTela} onVerTerminal={() => setVerTerminal(true)} />
      )}
    </div>
  );
}

/** Conversa (id e estado) da sessão desta aba. Relida a cada poucos segundos: o "pronto" (agente
 *  parado) decide se dá para trocar agora. */
function useConversaDaSessao(sessionId: string, intervaloMs = 3_000) {
  const [conversa, setConversa] = useState<Conversation | null>(null);
  usePoll(async () => {
    const sessao = (await listTerminalSessions()).find((item) => item.id === sessionId);
    if (!sessao?.conversation_id) return;
    const dados = await request<Timeline>(`/conversas/${encodeURIComponent(sessao.conversation_id)}/timeline`);
    if (dados.conversation) setConversa(dados.conversation);
  }, () => undefined, [sessionId], intervaloMs);
  return conversa;
}

/**
 * Conta, modelo e esforço no modo Terminal — os mesmos chips da conversa. Trocar reabre a mesma
 * sessão com `--resume` (a aba continua a mesma), só com o agente parado.
 */
function FaixaDoTerminal({ sessionId, abas }: { sessionId: string; abas: ReactNode }) {
  const conversa = useConversaDaSessao(sessionId);
  const [erro, setErro] = useState<string | null>(null);

  async function aplicar(ajustes: Ajustes) {
    if (!conversa?.capabilities) return;
    setErro(null);
    await request(`/conversas/${encodeURIComponent(conversa.id)}/ajustes`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": actionKey(), "If-Match": conversa.capabilities.revision },
      body: JSON.stringify(ajustes),
    }).catch((motivo) => {
      setErro(motivo instanceof Error ? motivo.message : String(motivo));
      throw motivo;
    });
  }

  if (!conversa?.capabilities && !abas) return null;
  return (
    <div className="aba-agente-topo">
      {abas}
      <span className="flex-1" />
      {erro && <span role="alert" className="text-[11px] text-danger">{erro}</span>}
      {conversa?.capabilities && (
        <div className="aba-agente-chips">
          <AjustesDaConversa conversaId={conversa.id} pronto={podeReabrir(conversa)} onAplicar={aplicar} />
        </div>
      )}
    </div>
  );
}

/** Conversa | Terminal — as mesmas abas da página web, nos dois modos da aba de agente. */
function AbasDoAgente({ vendo, onTrocar }: { vendo: "conversa" | "terminal"; onTrocar: (aba: "conversa" | "terminal") => void }) {
  return (
    <div className="aba-agente-abas" role="tablist" aria-label="Visualização">
      <button type="button" role="tab" aria-selected={vendo === "conversa"} onClick={() => onTrocar("conversa")}
        className={`w-aba${vendo === "conversa" ? " w-aba-ativa" : ""}`}>
        <ChatIcon aria-hidden className="h-3.5 w-3.5" />Conversa
      </button>
      <button type="button" role="tab" aria-selected={vendo === "terminal"} onClick={() => onTrocar("terminal")}
        className={`w-aba${vendo === "terminal" ? " w-aba-ativa" : ""}`}>
        <TerminalIcon aria-hidden className="h-3.5 w-3.5" />Terminal
      </button>
    </div>
  );
}

/** Título e etiqueta de status da conversa, à direita das abas. Parada e pronta não mostra nada: só o
 *  que pede olhar (trabalhando, aprovar, interrompido). O motivo de uma parada fica no tooltip. */
function ResumoDaConversa({ conversa }: { conversa: Conversation }) {
  const status = statusDaConversa(
    { state: (conversa.capabilities?.approve ? "approval_required" : conversa.state) as TerminalSession["state"],
      notice: (conversa.notice ?? undefined) as TerminalSession["notice"] },
    false,
  );
  const aviso = conversa.notice === "usage_limit" ? "Parou no limite de uso" : conversa.notice === "api_error" ? "Parou num erro da API" : null;
  return (
    <div className="aba-agente-resumo" title={aviso ? `${conversa.title} — ${aviso}` : conversa.title}>
      {conversa.provider && <AgentIcon provider={conversa.provider} size={14} className="shrink-0" />}
      <span className="aba-agente-titulo">{conversa.title}</span>
      <EtiquetaDoStatus status={status} />
    </div>
  );
}

/**
 * Arrastar arquivos do Windows para a conversa. No app o arrastar é do Tauri (caminhos, não
 * `File`) e não chega aos eventos de soltar da página: lê os arquivos aqui e entrega à conversa
 * pelo `EVENTO_ANEXAR` — dali em diante é o mesmo anexo do celular e da web.
 */
function useSoltarArquivos(area: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    let desligar: (() => void) | undefined;
    let desmontado = false;
    const tela = () => area.current?.querySelector(".chat-tela") ?? null;
    const dentro = (posicao: { x: number; y: number }) => {
      const caixa = area.current?.getBoundingClientRect();
      const escala = window.devicePixelRatio || 1;
      const x = posicao.x / escala, y = posicao.y / escala;
      return Boolean(caixa && x >= caixa.left && x <= caixa.right && y >= caixa.top && y <= caixa.bottom);
    };
    void (async () => {
      try {
        const { getCurrentWebviewWindow } = await import("@tauri-apps/api/webviewWindow");
        const parar = await getCurrentWebviewWindow().onDragDropEvent(async (evento) => {
          const dados = evento.payload;
          const alvo = tela();
          if (!alvo) return;
          if (dados.type === "leave") { alvo.dispatchEvent(new CustomEvent(EVENTO_ARRASTANDO, { detail: false })); return; }
          const aqui = dentro(dados.position);
          if (dados.type === "enter" || dados.type === "over") {
            alvo.dispatchEvent(new CustomEvent(EVENTO_ARRASTANDO, { detail: aqui }));
            return;
          }
          alvo.dispatchEvent(new CustomEvent(EVENTO_ARRASTANDO, { detail: false }));
          if (!aqui) return;
          const { readFile } = await import("@tauri-apps/plugin-fs");
          const arquivos: File[] = [];
          for (const caminho of dados.paths) {
            const nome = caminho.split(/[\/]/).pop() || "anexo";
            try {
              arquivos.push(new File([await readFile(caminho)], nome, { type: tipoPelaExtensao(nome) }));
            } catch {
              // Pasta ou arquivo sem acesso: pula — os outros seguem.
            }
          }
          if (arquivos.length > 0) alvo.dispatchEvent(new CustomEvent(EVENTO_ANEXAR, { detail: arquivos }));
        });
        if (desmontado) parar(); else desligar = parar;
      } catch {
        // Fora do Tauri (testes): o arrastar do navegador já é tratado pela própria conversa.
      }
    })();
    return () => { desmontado = true; desligar?.(); };
  }, [area]);
}

function ChatDaSessao({ sessionId, oculta = false, onVerTerminal }: { sessionId: string; oculta?: boolean; onVerTerminal: () => void }) {
  const [conversa, setConversa] = useState<Conversation | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  /** Pasta da sessão (projeto ou worktree): é dela a branch mostrada no topo. */
  const [pasta, setPasta] = useState<string | null>(null);
  const area = useRef<HTMLDivElement>(null);
  useSoltarArquivos(area);
  /** Quando a sessão nasceu: só sessão recém-aberta mostra a tela de abertura. */
  const [criadaEm, setCriadaEm] = useState<number | null>(null);
  /** Trava: depois que o agente ficou pronto (ou o tempo acabou), a abertura não volta. */
  const [aberta, setAberta] = useState(false);
  // O estado no topo acompanha o agente (a conversa acima é lida uma vez, para montar o chat).
  // Abrindo, relê a cada segundo para as etapas andarem junto com o terminal.
  const aoVivo = useConversaDaSessao(sessionId, aberta ? 3_000 : 1_000);
  const caps = (aoVivo ?? conversa)?.capabilities;
  const pronto = Boolean(caps && (caps.prompt || caps.approve || caps.escolha || caps.enfileirar));
  useEffect(() => { if (pronto) setAberta(true); }, [pronto]);
  // ponytail: 45 s fixos; o agente que não sobe nesse tempo cai na conversa com o motivo de sempre.
  useEffect(() => { const desiste = window.setTimeout(() => setAberta(true), 45_000); return () => window.clearTimeout(desiste); }, []);
  const recente = criadaEm === null || Date.now() - criadaEm < 90_000;
  const abrindo = !aberta && !pronto && !erro && recente;
  const etapa = !conversa ? 0 : !caps || caps.iniciando ? 1 : 2;

  const carregar = useCallback(async () => {
    // Sessão recém-aberta: o engine pode ainda estar subindo o processo (wsl.exe frio leva ~3 s) ou
    // registrando a conversa. Tenta de novo sozinho antes de mostrar erro — antes o primeiro tropeço
    // virava uma tela de erro com botão, e o "tentar de novo" era trabalho do usuário.
    let ultimoErro = "";
    for (let tentativa = 0; tentativa < 5; tentativa += 1) {
      if (tentativa > 0) await new Promise((resolve) => setTimeout(resolve, 800 * tentativa));
      try {
        const sessao = (await listTerminalSessions()).find((item) => item.id === sessionId);
        if (sessao?.cwd) setPasta(sessao.cwd);
        if (sessao?.created_at_ms) setCriadaEm(sessao.created_at_ms);
        if (!sessao?.conversation_id) {
          ultimoErro = "Esta aba ainda não tem uma conversa registrada. Mande a primeira mensagem pelo terminal.";
          continue;
        }
        const dados = await request<Timeline>(`/conversas/${encodeURIComponent(sessao.conversation_id)}/timeline`);
        if (!dados.conversation) throw new ApiError("O engine em execução é anterior à visão Conversa. Reinicie o OMNI.", 0);
        setConversa(dados.conversation);
        setErro(null);
        return;
      } catch (motivo) {
        ultimoErro = motivo instanceof Error ? motivo.message : String(motivo);
        // Engine desatualizado não melhora com novas tentativas: explica na hora.
        if ((motivo instanceof ApiError && motivo.status === 0) || /unknown variant|mais antigo/.test(ultimoErro)) break;
      }
    }
    setErro(ultimoErro);
  }, [sessionId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  return (
    // `invisible` (e não desmontar): a guarda do colar em `MobileApp` ignora conversa dentro de `.invisible`.
    <div ref={area} aria-hidden={oculta || undefined}
      className={`aba-camada aba-conversa-tela absolute inset-0 z-20 flex flex-col bg-bg-surface${oculta ? " invisible" : ""}`}>
      <div className="aba-agente-topo">
        <AbasDoAgente vendo="conversa" onTrocar={(aba) => { if (aba === "terminal") onVerTerminal(); }} />
        {pasta && <ProjetoDaConversa pasta={pasta} />}
        <span className="flex-1" />
        {!abrindo && (aoVivo ?? conversa) && <ResumoDaConversa conversa={(aoVivo ?? conversa)!} />}
        {pasta && <GitBranchStatus projectPath={pasta} />}
      </div>
      {abrindo ? (
        <AbrindoAgente provider={(aoVivo ?? conversa)?.provider ?? null} etapa={etapa}
          onVerTerminal={onVerTerminal} onPular={() => setAberta(true)} />
      ) : conversa ? (
        <div className="w-painel-central">
          <ConversationDetail key={conversa.id} conversation={conversa} refresh={carregar} />
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-xs text-text-secondary">{erro ?? "Abrindo a conversa…"}</p>
          {erro && (
            <button type="button" onClick={() => void carregar()} className="btn btn-ghost min-h-0 px-2 py-1 text-xs">
              Tentar de novo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Conversa fechada sendo reaberta: o terminal sobe, o `--resume` é digitado e o agente lê o histórico.
 * Antes disso a conversa dizia "trabalhando" (saída do shell) e depois "entrada não reconhecida"
 * (o agente ainda não existia). Aqui cada etapa aparece, com o ícone do agente animado.
 */
function AbrindoAgente({ provider, etapa, onVerTerminal, onPular }: {
  provider: string | null; etapa: number; onVerTerminal: () => void; onPular: () => void;
}) {
  const nome = (provider && NOME_DO_AGENTE[provider]) || "agente";
  const etapas = [
    ["Abrindo o terminal", "Preparando a sessão neste computador"],
    [`Iniciando o ${nome}`, "O comando de retomar a conversa está sendo digitado no terminal"],
    ["Carregando a conversa", "O agente está lendo o histórico; conversas longas demoram mais"],
  ];
  return (
    <div className="abrindo-agente" role="status" aria-live="polite">
      <div className="abrindo-agente-icone" aria-hidden>
        <span className="abrindo-agente-orbita" />
        {provider ? <AgentIcon provider={provider} size={30} /> : <TerminalIcon className="h-7 w-7" />}
      </div>
      <ol className="abrindo-agente-etapas">
        {etapas.map(([titulo, detalhe], i) => (
          <li key={titulo} data-estado={i < etapa ? "feito" : i === etapa ? "agora" : "depois"}>
            <span className="abrindo-agente-marca" aria-hidden>{i < etapa ? <CheckIcon className="h-3 w-3" /> : i + 1}</span>
            <span>
              <span className="abrindo-agente-titulo">{titulo}{i === etapa && <span className="abrindo-agente-reticencias" />}</span>
              {i === etapa && <span className="abrindo-agente-detalhe">{detalhe}</span>}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex gap-2">
        <button type="button" onClick={onVerTerminal} className="btn btn-ghost min-h-0 px-2 py-1 text-xs">Ver terminal</button>
        <button type="button" onClick={onPular} className="btn btn-ghost min-h-0 px-2 py-1 text-xs">Mostrar a conversa</button>
      </div>
    </div>
  );
}

/** Ícone e nome do projeto da conversa no topo da aba: o mesmo símbolo da lateral. */
function ProjetoDaConversa({ pasta }: { pasta: string }) {
  const projeto = useProjetoDaPasta(pasta);
  return (
    <span className="aba-agente-projeto" title={pasta}>
      <SimboloDoProjeto project={projeto ?? { path: pasta }} className="h-4 w-4" />
      <span className="truncate">{projeto?.name ?? baseName(pasta)}</span>
    </span>
  );
}
