import { TitleBar } from "./components/TitleBar";
import { LayoutPresetPicker } from "./features/workspace/LayoutPresetPicker";
import { UsoDeTodasAsContas } from "./features/terminal/UsoDeTodasAsContas";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppBackground } from "./components/backgrounds/AppBackground";
import { SettingsView } from "./components/SettingsView";
import { Sidebar } from "./components/Sidebar";
import { fileKind, joinPath } from "./features/files/filesService";
import { semLocal } from "./mobile/api";
import { exists } from "@tauri-apps/plugin-fs";
import { EVENTO_ABRIR_ARQUIVO } from "./mobile/anexos";
import { QuickOpen } from "./features/files/QuickOpen";
import { useWorkspace } from "./features/workspace/useWorkspace";
import { collectResourceIds, findPane } from "./features/workspace/workspaceReducer";
import { RodapeDoProjeto, WorkspaceView } from "./features/workspace/WorkspaceView";
import { useKanban } from "./features/kanban/useKanban";
import { useKanbanDispatcher } from "./features/kanban/useKanbanDispatcher";
import { SessionProvidersContext } from "./features/terminal/sessionProviders";
import { ProjetosContext } from "./features/projects/projetosContext";
import { useTerminalSessions } from "./features/terminal/useTerminalSessions";
import { latestPerConversation, useAttention, type AttentionItem } from "./features/terminal/useAttention";
import { useAttentionNotifier } from "./features/terminal/useAttentionNotifier";
import { useJanelaEmFoco } from "./hooks/useJanelaEmFoco";
import {
  closeTerminal,
  duplicateTerminal,
  ensureAgentTrust,
  ensureEngine,
  attachTerminal,
  beginConversation,
  listAgentClis,
  listConversations,
  restartTerminal,
  spawnTerminal,
} from "./features/terminal/terminalService";
import { ConhecimentoView } from "./features/conhecimento/ConhecimentoView";
import { RoadmapsView } from "./features/roadmaps/RoadmapsViewTardio"; // Estudos: só carrega ao abrir.
import { RotinasView } from "./features/rotinas/RotinasView";
import { notificarNoPc, useAvisosDeRotinas } from "./mobile/useAvisosDeRotinas";
import { HistoryView } from "./features/history/HistoryView";
import { FluxosView } from "./features/fluxos/FluxosView";
import { Panorama } from "./features/panorama/Panorama";
import { EyeIcon } from "./components/ui/PixelIcon";
import { levarParaConta, resumeCommand, samePath, type HistoryEntry } from "./features/history/historyService";
import { rememberProject } from "./services/recentProjectsService";
import { primeSshDrives } from "./features/projects/targetState";
import type { SettingsSection } from "./hooks/useNotifications";
import { useSettings } from "./hooks/useSettings";
import { matchesShortcut } from "./lib/shortcuts";

type View = "workspace" | "settings" | "history" | "fluxos" | "panorama" | "conhecimento" | "estudos" | "rotinas";

export function App() {
  const [view, setView] = useState<View>("workspace");
  const [settingsSection, setSettingsSection] = useState<SettingsSection | undefined>();
  // Para onde o "fechar" das Configurações volta: a tela de antes, com o workspace intacto no reducer.
  const [viewBeforeSettings, setViewBeforeSettings] = useState<Exclude<View, "settings">>("workspace");
  // Mesma ideia para o Histórico. Aberto por cima das Configurações, volta para a tela de antes
  // delas — senão fechar o histórico reabriria as Configurações, que o usuário já tinha deixado.
  const [viewBeforeHistory, setViewBeforeHistory] = useState<Exclude<View, "history">>("workspace");
  const { settings, updateSettings, resetSettings } = useSettings();
  // Memo: o objeto novo a cada render faria o `useWorkspace` recalcular a projeção à toa.
  const temaPublicado = useMemo(
    () => ({ accent: settings.accent, theme: settings.theme, background: settings.background, glass: settings.glass, estilo: settings.estilo }),
    [settings.accent, settings.theme, settings.background, settings.glass, settings.estilo]
  );
  const { workspace, activeProject, dispatch, workspaces, activeWorkspaceId } = useWorkspace(temaPublicado);
  const { sessions, online: engineOnline } = useTerminalSessions();
  const { kanban, dispatch: kanbanDispatch } = useKanban();
  useKanbanDispatcher(kanban, kanbanDispatch, workspace.projects, sessions);
  // Com as Configurações abertas nenhuma pane está na tela, e com a janela fora de foco ninguém
  // está olhando para ela — nos dois casos nada pode ser marcado como visto.
  const janelaEmFoco = useJanelaEmFoco();
  const { items: attention, all: allAttention, dismiss: dismissAttention } = useAttention(
    sessions,
    workspaces,
    activeWorkspaceId,
    view === "workspace" && janelaEmFoco
  );

  useAttentionNotifier(allAttention, settings.notifyAttention, attention);
  useAvisosDeRotinas((titulo, corpo) => void notificarNoPc(titulo, corpo));

  // Sessões por id: a barra de abas troca o ícone de conversa pela marca do agente, e o rodapé
  // descobre provider, conta e transcript da aba em foco.
  const sessionsById = useMemo(
    () => Object.fromEntries(sessions.map((session) => [session.id, session])),
    [sessions]
  );
  const todosOsProjetos = useMemo(() => workspaces.flatMap((item) => item.projects), [workspaces]);

  function closeSettings() {
    setView(viewBeforeSettings);
  }

  function openHistory() {
    if (view === "history") return;
    const origem = view === "settings" ? viewBeforeSettings : view;
    // Histórico → Configurações → Histórico: mantém a volta que o primeiro Histórico já guardou.
    if (origem !== "history") setViewBeforeHistory(origem);
    setView("history");
  }

  function closeHistory() {
    setView(viewBeforeHistory);
  }

  // O engine devolve em `session.name` o nome da **conversa** (o primeiro prompt, ou o que o usuário
  // renomeou). Espelhar aqui é o que faz a aba deixar de ser "Claude · agent" sem cada tela precisar
  // saber o que é conversa. O reducer ignora quando o nome não mudou.
  useEffect(() => {
    for (const session of sessions) {
      if (!session.name) continue;
      dispatch({
        type: "RENAME_TAB_RESOURCE",
        fromResourceId: session.id,
        toResourceId: session.id,
        title: session.name,
      });
    }
  }, [sessions, activeProject?.id, dispatch]);

  // Qual unidade é qual máquina remota: lido uma vez, para os polls saberem que um projeto em
  // `X:\...` é SSH e não disco local (ver `targetState`).
  useEffect(() => {
    void primeSshDrives();
  }, []);

  useEffect(() => {
    if (view !== "settings" && view !== "history" && view !== "panorama") return;
    function onKeyDown(event: KeyboardEvent) {
      // Esc dentro de campo/menu é do campo; só fecha a tela se ninguém mais tratou a tecla.
      if (event.defaultPrevented || (event.target as HTMLElement | null)?.closest?.("input, textarea, [role=listbox]")) return;
      if (!matchesShortcut(event, "closeSettings")) return;
      event.preventDefault();
      setView(view === "settings" ? viewBeforeSettings : view === "panorama" ? "workspace" : viewBeforeHistory);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [view, viewBeforeSettings, viewBeforeHistory]);

  function focusSession(item: AttentionItem) {
    dispatch({
      type: "FOCUS_SESSION",
      workspaceId: item.workspaceId,
      projectId: item.projectId,
      sessionId: item.sessionId,
      title: item.sessionName,
    });
    setView("workspace");
  }

  async function runInTerminal(title: string, command: string) {
    if (!activeProject) return;
    await ensureEngine();
    const session = await spawnTerminal({
      projectId: activeProject.id,
      name: title,
      cwd: activeProject.path,
      rows: 30,
      cols: 120,
      initialCommand: command,
    });
    dispatch({ type: "ATTACH_TERMINAL", sessionId: session.id, title: session.name });
    setView("workspace");
  }

  // "Login de 1 ano" (Configurações → Contas): `claude setup-token` numa aba com a conta escolhida; o
  // engine guarda o token que aparecer na tela (`guardar_token_do_setup`).
  const loginLongo = useRef<(detalhe: { profileId: string; nome: string }) => Promise<void>>(async () => undefined);
  loginLongo.current = async ({ profileId, nome }) => {
    if (!activeProject) throw new Error("Abra um projeto antes: o login roda numa aba de terminal dele.");
    await ensureEngine();
    const session = await spawnTerminal({
      projectId: activeProject.id, name: `Login de 1 ano · ${nome}`, cwd: activeProject.path, rows: 30, cols: 120,
      initialCommand: "claude setup-token", provider: "claude", profileId,
    });
    dispatch({ type: "ATTACH_TERMINAL", sessionId: session.id, title: session.name });
    setView("workspace");
  };
  useEffect(() => {
    const abrir = (evento: Event) => {
      const { profileId, nome, ok, falha } = (evento as CustomEvent<{ profileId: string; nome: string; ok: () => void; falha: (motivo: Error) => void }>).detail;
      loginLongo.current({ profileId, nome }).then(ok, falha);
    };
    window.addEventListener("omni:login-longo", abrir);
    return () => window.removeEventListener("omni:login-longo", abrir);
  }, []);

  function openFile(path: string, kind: "file" | "markdown") {
    if (!activeProject) return;
    const title = path.split(/[\\/]/).filter(Boolean).pop() ?? path;
    dispatch({ type: "CREATE_TAB", paneId: activeProject.activePaneId, kind, title, resourceId: path });
    setView("workspace");
  }

  // Arquivo citado na conversa (`src/App.tsx:42`): relativo é do projeto, absoluto vale como está.
  // Fora do projeto o painel recusa ler, como em qualquer arquivo aberto.
  const abrirCitado = useRef(openFile);
  abrirCitado.current = openFile;
  const projetoDaCitacao = activeProject?.path ?? null;
  useEffect(() => {
    if (!projetoDaCitacao) return;
    const abrir = (evento: Event) => {
      const { caminho: citado, ok, falha } = (evento as CustomEvent<{ caminho: string; ok: () => void; falha: (motivo: Error) => void }>).detail;
      const caminho = semLocal(citado).replace(/^\.[\\/]/, "");
      const absoluto = /^([A-Za-z]:)?[\\/]/.test(caminho) ? caminho : joinPath(projetoDaCitacao, caminho);
      // Citado mas inexistente (o agente ainda vai criar, ou foi apagado): avisa sem abrir aba vazia.
      exists(absoluto).then((tem) => {
        if (!tem) return falha(new Error("Não existe no disco"));
        abrirCitado.current(absoluto, fileKind(absoluto));
        ok();
      }, falha);
    };
    window.addEventListener(EVENTO_ABRIR_ARQUIVO, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_ARQUIVO, abrir);
  }, [projetoDaCitacao]);

  /** Reabre uma conversa do Histórico num terminal do projeto dela — adicionando o projeto ao
   *  workspace ativo se ele ainda não estiver aberto em nenhum. */
  async function resumeHistory(entry: HistoryEntry, profileId: string = entry.profile_id) {
    const cwd = entry.cwd;
    if (!cwd) throw new Error("Essa conversa não registrou a pasta onde rodou.");
    const cli = (await listAgentClis()).find((item) => item.id === entry.provider);
    if (!cli?.available) throw new Error(`${cli?.label ?? entry.provider} não foi encontrado no PATH.`);
    const found = workspaces
      .flatMap((item) => item.projects.map((project) => ({ workspaceId: item.id, project })))
      .find(({ project }) => samePath(project.path, cwd));
    const workspaceId = found?.workspaceId ?? activeWorkspaceId;
    if (!workspaceId) throw new Error("Crie um workspace antes de retomar a conversa.");
    // Id escolhido aqui pra já nascer a sessão no projeto certo, antes do reducer rodar.
    const projectId = found?.project.id ?? `project-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    if (!found) {
      rememberProject(cwd);
      dispatch({ type: "ADD_PROJECT", path: cwd, id: projectId });
    }

    await ensureEngine();
    // Outra conta: o transcript vai para lá antes, senão o `--resume` não acha a conversa.
    await levarParaConta(entry, profileId);
    await ensureAgentTrust(cli.id, cwd, profileId);
    // Sem conversa ligada, a aba Conversa não tem o que mostrar: reusa a do OMNI com esta sessão
    // ou registra uma nova (conversa aberta fora do OMNI).
    const command = resumeCommand(cli.command, entry);
    const existente = (await listConversations()).find((c) => c.segments.some((s) => s.external_session_id === entry.session_id));
    const conversationId = existente?.id
      ?? (await beginConversation({ projectId, cwd, provider: cli.id, profileId, command, title: entry.title ?? undefined })).conversation_id;
    const session = await spawnTerminal({
      projectId,
      name: `${cli.label} · ${(entry.title ?? "retomada").slice(0, 40)}`,
      cwd,
      rows: 30,
      cols: 120,
      initialCommand: command,
      provider: cli.id,
      profileId,
      conversationId,
      externalSessionId: entry.session_id,
    });
    await attachTerminal(conversationId, session.id).catch(() => undefined);
    dispatch({ type: "FOCUS_SESSION", workspaceId, projectId, sessionId: session.id, title: session.name });
    setView("workspace");
  }

  const paneAtiva = activeProject ? findPane(activeProject.layout, activeProject.activePaneId) : null;
  const sessaoAtiva = paneAtiva?.tabs.find((tab) => tab.id === paneAtiva.activeTabId)?.resourceId ?? null;

  return (
    <SessionProvidersContext.Provider value={sessionsById}>
    <ProjetosContext.Provider value={todosOsProjetos}>
    <div className="flex h-screen flex-col overflow-hidden">
      <AppBackground settings={settings} />
      <TitleBar
        trilha={
          view === "settings" ? ["Configurações"]
            : view === "history" ? ["Histórico"]
            : view === "conhecimento" ? ["Conhecimento"]
            : view === "estudos" ? ["Estudos"]
            : view === "rotinas" ? ["Rotinas"]
            : view === "fluxos" ? ["Fluxos de agentes"]
            : view === "panorama" ? ["Panorama"]
            : [workspaces.find((item) => item.id === activeWorkspaceId)?.name, activeProject?.name].filter((parte): parte is string => Boolean(parte))
        }
        dica={view === "workspace" ? activeProject?.path : undefined}
        acoes={<>
          <button type="button" aria-label="Panorama" aria-pressed={view === "panorama"} title="Panorama: tudo o que está rodando"
            onClick={() => setView(view === "panorama" ? "workspace" : "panorama")}
            className={`titlebar-acao${view === "panorama" ? " is-aberto" : ""}`}>
            <EyeIcon aria-hidden className="h-3.5 w-3.5" />
            Panorama
          </button>
          <UsoDeTodasAsContas engineOnline={engineOnline} contaAtiva={sessaoAtiva ? sessionsById[sessaoAtiva]?.profile_id ?? null : null} />
          {view === "workspace" && activeProject && <LayoutPresetPicker onEscolher={(preset) => dispatch({ type: "APPLY_LAYOUT_PRESET", preset })} />}
        </>}
        onHome={() => setView("workspace")}
        onOpenSettings={(section) => {
          setSettingsSection(section);
          if (view !== "settings") setViewBeforeSettings(view);
          setView("settings");
        }}
      />
      <div className="flex min-h-0 flex-1">
      <QuickOpen projectPath={activeProject?.path ?? null} onOpenFile={(path) => openFile(path, fileKind(path))} />
      <Sidebar
        workspaces={workspaces}
        activeWorkspaceId={activeWorkspaceId}
        onSelectWorkspace={(workspaceId) => dispatch({ type: "SELECT_WORKSPACE", workspaceId })}
        onCreateWorkspace={(name) => dispatch({ type: "ADD_WORKSPACE", name })}
        // Fechar só esconde: os agentes continuam rodando e o workspace volta igual.
        onHideWorkspace={(workspaceId) => dispatch({ type: "HIDE_WORKSPACE", workspaceId })}
        onShowWorkspace={(workspaceId) => { dispatch({ type: "SHOW_WORKSPACE", workspaceId }); setView("workspace"); }}
        onDeleteWorkspace={(workspaceId) => {
          const closingWorkspace = workspaces.find((item) => item.id === workspaceId);
          const closing = (closingWorkspace?.projects ?? [])
            .flatMap((project) => collectResourceIds(project.layout))
            .map((id) => closeTerminal(id));
          void Promise.allSettled(closing).then(() => dispatch({ type: "DELETE_WORKSPACE", workspaceId }));
        }}
        onMoveWorkspace={(workspaceId, beforeId) => dispatch({ type: "MOVE_WORKSPACE", workspaceId, beforeId })}
        onRemoveProjectFromWorkspace={(workspaceId, projectId) => {
          const project = workspaces.find((item) => item.id === workspaceId)?.projects.find((item) => item.id === projectId);
          const closing = project ? collectResourceIds(project.layout).map((id) => closeTerminal(id)) : [];
          void Promise.allSettled(closing).then(() => dispatch({ type: "CLOSE_PROJECT_IN_WORKSPACE", workspaceId, projectId }));
        }}
        onRenameWorkspace={(workspaceId, name) => dispatch({ type: "RENAME_WORKSPACE", workspaceId, name })}
        onSetWorkspaceIcon={(workspaceId, icone) => dispatch({ type: "SET_WORKSPACE_ICON", workspaceId, icone })}
        onSetProjectIcon={(projectId, icone) => dispatch({ type: "SET_PROJECT_ICON", projectId, icone })}
        attention={attention}
        onFocusSession={focusSession}
        onDismissAttention={(item) => dismissAttention(item.sessionId)}
        onRunInTerminal={(title, command) => void runInTerminal(title, command).catch(() => undefined)}
        projects={workspace.projects}
        activeProjectId={workspace.activeProjectId}
        activeProjectPath={activeProject?.path ?? null}
        onOpenFile={openFile}
        onFileRenamed={(fromPath, toPath, title) => {
          dispatch({ type: "RENAME_TAB_RESOURCE", fromResourceId: fromPath, toResourceId: toPath, title });
        }}
        onPathDeleted={(path) => {
          dispatch({ type: "CLOSE_TABS_BY_RESOURCE_PREFIX", prefix: path });
        }}
        // Uma linha por conversa: as tentativas antigas do failover (uma sessão parada por troca
        // de conta) repetiam a mesma conversa dez vezes na lista.
        activeSessionId={sessaoAtiva}
        terminalSessions={latestPerConversation(
          sessions.filter((session) => session.project_id === workspace.activeProjectId),
        )}
        agentSessions={latestPerConversation(sessions.filter((session) => session.provider))}
        showSettings={view === "settings"}
        showHistory={view === "history"}
        showFluxos={view === "fluxos"}
        onOpenFluxos={() => {
          // Com projeto aberto, o fluxo é uma aba como as outras (divide, arrasta, fica ao lado do
          // agente). Sem projeto, só existem os fluxos globais: tela cheia.
          if (!activeProject) { setView("fluxos"); return; }
          dispatch({ type: "CREATE_TAB", paneId: activeProject.activePaneId, kind: "fluxos", title: "Fluxos de agentes" });
          setView("workspace");
        }}
        onOpenHistory={openHistory}
        showConhecimento={view === "conhecimento"}
        onOpenConhecimento={() => setView("conhecimento")}
        showEstudos={view === "estudos"}
        onOpenEstudos={() => setView("estudos")}
        showRotinas={view === "rotinas"}
        onOpenRotinas={() => setView("rotinas")}
        onResumeHistory={resumeHistory}
        onHome={() => setView("workspace")}
        onAddProject={(path) => {
          rememberProject(path);
          dispatch({ type: "ADD_PROJECT", path });
          setView("workspace");
        }}
        onSelectProject={(projectId) => {
          dispatch({ type: "SELECT_PROJECT", projectId });
          setView("workspace");
        }}
        onCloseProject={(projectId) => {
          const project = workspace.projects.find((item) => item.id === projectId);
          const closing = project ? collectResourceIds(project.layout).map((id) => closeTerminal(id)) : [];
          void Promise.allSettled(closing).then(() => dispatch({ type: "CLOSE_PROJECT", projectId }));
        }}
        onMoveProject={(projectId, beforeId) => dispatch({ type: "MOVE_PROJECT", projectId, beforeId })}
        onAttachTerminal={(sessionId, title) => {
          dispatch({ type: "ATTACH_TERMINAL", sessionId, title });
          setView("workspace");
        }}
        onCloseTerminal={(sessionId) => {
          void closeTerminal(sessionId).catch(() => undefined);
          // Fecha (ou reseta, se for a última tab) qualquer tab presa nessa sessão — senão ela
          // fica apontando pra um resourceId morto e o poll do TerminalPane vira "session not
          // found" pra sempre.
          dispatch({ type: "CLOSE_TABS_BY_RESOURCE_PREFIX", prefix: sessionId });
        }}
        onDuplicateTerminal={(sessionId) => {
          void duplicateTerminal(sessionId)
            .then((session) => dispatch({ type: "ATTACH_TERMINAL", sessionId: session.id, title: session.name }))
            .catch(() => undefined);
        }}
        onRestartTerminal={(sessionId) => { void restartTerminal(sessionId).catch(() => undefined); }}
        onOpenGitDiff={(file, staged) => {
          if (!activeProject) return;
          const title = file.split(/[\\/]/).filter(Boolean).pop() ?? file;
          dispatch({
            type: "CREATE_TAB",
            paneId: activeProject.activePaneId,
            kind: "git-diff",
            title: `${title} (diff)`,
            resourceId: `${staged ? "staged" : "unstaged"}::${file}`,
          });
          setView("workspace");
        }}
        onOpenGitGraph={() => {
          if (!activeProject) return;
          dispatch({ type: "CREATE_TAB", paneId: activeProject.activePaneId, kind: "git-graph", title: "Git Graph" });
          setView("workspace");
        }}
        kanban={kanban}
        onOpenKanban={() => {
          if (!activeProject) return;
          dispatch({ type: "CREATE_TAB", paneId: activeProject.activePaneId, kind: "kanban", title: "Kanban" });
          setView("workspace");
        }}
        onOpenSettings={(section) => {
          setSettingsSection(section);
          if (view !== "settings") setViewBeforeSettings(view);
          setView("settings");
        }}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <main className="flex-1 min-h-0">
          {view === "panorama" ? (
            <Panorama
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              sessions={sessions}
              onSessao={(session, workspaceId, projectId) => {
                if (workspaceId && projectId) dispatch({ type: "FOCUS_SESSION", workspaceId, projectId, sessionId: session.id, title: session.name });
                else dispatch({ type: "ATTACH_TERMINAL", sessionId: session.id, title: session.name });
                setView("workspace");
              }}
              onProjeto={(workspaceId, projectId) => {
                dispatch({ type: "SHOW_WORKSPACE", workspaceId });
                dispatch({ type: "SELECT_PROJECT", projectId });
                setView("workspace");
              }}
              onAba={(workspaceId, projectId, paneId, tabId) => {
                dispatch({ type: "SHOW_WORKSPACE", workspaceId });
                dispatch({ type: "SELECT_PROJECT", projectId });
                dispatch({ type: "SELECT_TAB", paneId, tabId });
                setView("workspace");
              }}
              onWorkspace={(workspaceId) => { dispatch({ type: "SHOW_WORKSPACE", workspaceId }); setView("workspace"); }}
              onClose={() => setView("workspace")}
            />
          ) : view === "rotinas" ? (
            <RotinasView onClose={() => setView("workspace")}
              onAbrirSessao={(sessionId, title) => { dispatch({ type: "ATTACH_TERMINAL", sessionId, title }); setView("workspace"); }} />
          ) : view === "estudos" ? (
            <RoadmapsView continuar onClose={() => setView("workspace")} />
          ) : view === "conhecimento" ? (
            <ConhecimentoView onClose={() => setView("workspace")} />
          ) : view === "history" ? (
            <HistoryView onResume={resumeHistory} onClose={closeHistory} />
          ) : view === "fluxos" ? (
            <div className="h-full min-h-0 flex flex-col">
              <div className="flex-1 min-h-0">
                <FluxosView projectId={activeProject?.id ?? null} projectPath={activeProject?.path ?? null}
                  onAbrirSessao={(sessionId, title) => { dispatch({ type: "ATTACH_TERMINAL", sessionId, title }); setView("workspace"); }}
                  onClose={() => setView("workspace")} />
              </div>
              <RodapeDoProjeto projectPath={activeProject?.path ?? null} engineOnline={engineOnline} activeSessionId={null} />
            </div>
          ) : view === "settings" ? (
            <div className="h-full overflow-y-auto px-6 py-5 [scrollbar-gutter:stable]">
              <div className="w-full mx-auto max-w-[1180px]">
                <SettingsView
                  settings={settings}
                  onChange={updateSettings}
                  onReset={resetSettings}
                  initialSection={settingsSection}
                  projectPath={activeProject?.path ?? null}
                  projectPaths={[...new Set(workspaces.flatMap((item) => item.projects.map((project) => project.path)))]}
                  onClose={closeSettings}
                />
              </div>
            </div>
          ) : (
            <WorkspaceView
              project={activeProject}
              engineOnline={engineOnline}
              attention={attention}
              fileSaveMode={settings.fileSaveMode}
              agentView={settings.agentView}
              kanban={kanban}
              kanbanDispatch={kanbanDispatch}
              dispatch={dispatch}
            />
          )}
        </main>
      </div>
      </div>
    </div>
    </ProjetosContext.Provider>
    </SessionProvidersContext.Provider>
  );
}
