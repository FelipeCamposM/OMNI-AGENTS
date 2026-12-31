# Roadmap — OMNI AGENTS

Estado vivo. O que já foi entregue até a v0.7.7 (com caminhos de arquivo, decisões e armadilhas) está em
`roadmap-historico.md` — procure lá com grep antes de reinventar algo. Aqui ficam só as pendências e as
entregas novas.

**Como registrar:** entrega nova vai no fim, numa seção `### <assunto> (data)` com checkboxes, os
arquivos tocados e o próximo passo. Quando a pendência for resolvida, risque daqui.

## Pendências conhecidas

### Bugs achados, não corrigidos
- [ ] Duas sessões do Codex (ou do Antigravity no mesmo minuto) na mesma pasta podem trocar de conversa
  (`crates/omni-core/src/runtime.rs`, `antigravity.rs`).
- [ ] Uso do Antigravity mostra só o grupo Gemini, mesmo usando Claude/GPT dentro dele (`usage.rs`).
- [ ] Limpeza de conversas antigas: o índice do Codex (`thread_history_*.sqlite`) continua citando o rollout que foi
  para a Lixeira (o `codex resume` pode listar e não abrir).
- [ ] Projeto WSL: transcript fica no `~/.claude` da distro; o índice do app não enxerga.

### Detecção de estado
- [ ] Aprovação de edição de arquivo do Claude/Codex ("make the following edits?") e acesso de rede do Codex não
  são reconhecidos.

### Fluxos (`roadmaps/orquestracao/roadmap.md`)
- [ ] Troca de conta no limite recomeça a etapa do zero na conta nova (não leva o transcript, como o terminal faz).
- [ ] Tela de fluxos (editor) na web/celular.

### Plataforma e release
- [ ] macOS: atalhos usam Ctrl (Cmd esperado); AppImage some ao fechar com o engine vivo.
- [ ] SmartScreen no Windows: exige certificado Authenticode (decisão de custo).
- [ ] Engine de dev e o instalado usam a mesma porta de celular (47322).
- [ ] `.omni-agents/` dentro do projeto não entra no `.gitignore` dele.
- [ ] Prazo de tarefa chega sem aviso do sistema (só cor/contador).
- [ ] Web Push sem teste num aparelho real (só a cifra de ida e volta no teste); iPhone precisa do OMNI na tela inicial.
- [ ] Rotinas: "Mensagem" exige a conversa aberta na hora; fim de turno da conversa é heurística (parou depois de trabalhar). Rotina rodando nos dois engines (dev e instalado) dispara duas vezes.
- [ ] Web/celular: "abrir conversa do nó" em Fluxos só atualiza a lista (não abre a conversa direto); telas do PC no celular sem ajuste fino de layout, sem conferência visual ainda.
- [ ] `agendar` precisa da sessão da conversa aberta na hora (não retoma sozinho; desiste após 30 min). Codex talvez não repasse `OMNI_TERMINAL` ao MCP → agendar falha lá.

### Adiadas de propósito
- [ ] Persistência em SQLite pelo engine (hoje localStorage + JSON em AppData).
- [ ] Command palette.

## Entregas

### Web Push, páginas do app na web/celular e Relatório do dia (2026-12-31, release v0.7.21)
- Lateral: rodapé (Fluxos, Conhecimento, Estudos, Rotinas, Histórico, Configurações) virou barra de ícones numa linha
  (`.lateral-dock`, nome no tooltip). Configurações → Geral: Arquivos + Iniciar com o Windows empilhados ao lado de Avisos.
- Celular: sem zoom ao focar campo (16px em tela de toque); enviar com a fala ligada encerra a escuta (o texto não volta
  ao campo); conta/modelo/esforço numa linha só, encolhendo com reticências.
- Rotinas: cartão refeito (próxima execução com contagem, rodapé com status e ações, faixa de resumo, modelos prontos
  embaixo); chave liga/desliga agora é a `ext-chave` da plataforma (pílula no Suave).
- Rotinas: visual nos tokens da plataforma (sem cor por rotina; ícone neutro, accent no ativo). Botões primários/pressionados
  do esqueleto Histórico com texto branco (`index.css`, vale para Configurações/Histórico/Conhecimento).
- Tipo de rotina "relatorio" (`relatorio_do_dia`: commits, tarefas concluídas e conversas do dia → aviso no celular). Criada
  "Relatório do dia" às 23:59 no `rotinas.json` do engine dev e do instalado.
- Web Push (`mobile_push.rs`): VAPID ES256 + aes128gcm (ring), chave em `push-vapid.json` (nunca sai do PC), assinaturas em
  `push-assinaturas.json`, só serviços de push conhecidos. Dispara em aviso/pergunta do agente, rotina iniciada/concluída/falhou,
  agente terminou e aprovação. Cliente: `push` no `sw.js`, `usePush` em web/celular, "Testar com a página fechada" nos Ajustes.
- Rotas do engine para Fluxos, modelos de agente e Conhecimento (`mobile_paginas.rs`, projeto só se publicado pelo PC, envio de
  arquivo para a base). Serviços trocam `invoke` ↔ engine por `lib/dentroDoApp.ts`.
- Web (computador): Fluxos, Rotinas, Conhecimento e Estudos no topo (`#/fluxos` etc.). Celular: aba "Mais" com Fluxos, Rotinas,
  Conhecimento e Estudos (`PaginasDoApp.tsx`).

### Rotinas: prompt, comando, fluxo ou mensagem em horários marcados (2026-12-31, release v0.7.21)
- Novo item "Rotinas" no menu lateral (`src/features/rotinas/`), esqueleto do Histórico: cartões com cor/ícone,
  próxima vez, liga/desliga, Rodar agora, Editar, Apagar; modelos na tela vazia; abas Histórico e Agendados (os do agente).
- Editor: tipo (prompt para um modelo de agente, comando, fluxo salvo, mensagem numa conversa aberta), projeto,
  frequência (todo dia / dias da semana / datas certas no calendário), vários horários (rodas), duração (sem fim /
  até uma data / N vezes), avisos de início e fim, prévia das próximas vezes.
- Regra em `omni_core::rotinas` (validar, `proxima`); engine `mobile_rotinas.rs` (rotas `/rotinas*`, relógio no laço
  do agente a cada 15 s). Prompt e comando viram um fluxo de uma etapa na pasta do projeto (executor de fluxos).
  Hora perdida (> 30 min, PC desligado) ou anterior ainda rodando → "pulada", sem rodar atrasado.
- Avisos: `useAvisosDeRotinas` compara o histórico a cada 10 s → notificação do Windows no PC, `notificar` na web/celular.
- Corrigido: cartão de avisos do agente aceitava qualquer JSON como aviso (quebrava teste do WebApp).
- Testes: core `rotinas` (3), engine `rotina_salva_roda_e_pula_o_que_perdeu`, vitest `rotinas.test.tsx` (3).

### Agente no OMNI: celular, agendar, estudos + painel, relatório do dia, MCP em todas as IAs (2026-12-30, sem release)
- MCP do OMNI (`omni-rag/src/mcp_agente.rs`): `avisar_no_celular`, `perguntar_no_celular` (espera a resposta,
  `esperar_resposta_do_celular` continua), `agendar` / `listar_agendados` / `cancelar_agendado`, `criar_roadmap`,
  `criar_flashcards` (gravam nos arquivos dos Estudos). Toda chamada vai para `agente-registro.jsonl` (sem segredos).
- Engine (`mobile_agente.rs`): rotas `/agente/avisos`, `/agente/agendados`, `/agente/registro`; laço de 15 s manda
  o agendado na conversa (fila). Cada PTY recebe `OMNI_TERMINAL` para o MCP saber de qual conversa veio.
- Celular/web: cartão em "Precisa de você" (`AvisosDoAgente.tsx`) com opções, resposta livre, Ok e notificação.
- Configurações → Agente no OMNI: agendados (Cancelar), avisos/perguntas e linha do tempo das ferramentas.
- Relatórios → Hoje: conversas, tarefas concluídas (tarefa ganhou `feita_em`), commits; botão copia em Markdown.
- Extensões: "Usar nas outras IAs" copia um MCP global para as contas principais de Claude/Codex/Cursor
  (`compartilhar::levar_mcp_para_as_outras_ias`, mantém comentários do `config.toml`). Só no app do PC.
- Testes: `cargo test -p omni-rag` (55), engine `agente_avisa_pergunta_e_agenda`, core `mcp_de_uma_ia_vai_para_as_outras_duas`,
  vitest `AvisosDoAgente`, `RelatorioDoDia`.

### Estudos: visual no padrão das páginas, sem emojis (2026-11-25, sem release)

- Topo único `CabecalhoDosEstudos.tsx` (selo com sombra dura, título pixel, descrição, fechar) + abas com ícone
  (`AbasDosEstudos`, também no celular). Estilo em `estudos.css` (`es-*`): cantos retos, painéis com borda 2px,
  números em mono com filete de acento (como Conhecimento/Panorama), botões `es-botao`.
- Pomodoro (palco com grade de pontos, fases, dígitos mono, anel tracejado), Análises (barras retas, linha de
  meta), Mentor (conversa com avatar, cartão "Próximo passo" com selo alvo) e lista de Roadmaps refeitos.
- Emojis trocados por ícones pixel: novos `FireIcon`, `PauseIcon`, `TrophyIcon`, `MapIcon`, `CompassIcon`,
  `HourglassIcon`, `TargetIcon`, `ChartBarIcon`. `gen-pixel-icons.mjs` agora preserva os desenhados à mão
  (`StarFilledIcon`, `MicIcon`), que o gerador apagava.
- Ajustes: abas sem rolagem (`overflow-x` fazia o filete da aba ativa gerar scroll; agora quebram linha).
  Campo afundado (sombra interna) × botão saltado (sombra dura), inclusive `.field`/Select dentro de `.es`;
  form de novo/editar roadmap com `es-campo`/`es-botao`. Paleta `CORES` viva (as antigas pálidas viram a da
  mesma posição em `normalizarMeta`). Pomodoro: durações em `RodaDeNumeros.tsx` (roda tipo alarme do iPhone,
  scroll-snap, 1 linha por clique da roda, setas); matéria e tipo do Mentor no `Select` próprio. Meta do dia
  também aceita digitar (prop `digitavel`; valor fora do passo entra na roda).

### Estudos: Mentor de estudo com IA (2026-11-25, sem release)

- Aba **🧭 Mentor** (PC e celular, `#/estudos/mentor`): a pessoa guarda o contexto (o que estuda, plataformas de
  questões/videoaulas/música…) e conta o que está fazendo; a IA (CLI `claude -p`/`codex exec` sem tela) registra
  as atividades (aula, questões, acertos, minutos) e devolve o **próximo passo** (o quê, minutos, quantidade,
  plataforma) com botão que começa o Pomodoro com esse tempo (`acoesDoPomodoro.comecarCom`). Registro à mão também.
- `src/features/roadmaps/mentor.ts` (domínio, prompt, merge PC/celular por id) e `TelaDoMentor.tsx`.
- Arquivos gerais da raiz de estudos viraram lista fechada: `omni_core::roadmaps::{ler,gravar}_geral`
  (`pomodoros.json`, `mentor.json`); comandos `roadmaps_{ler,gravar}_geral`; rota `/roadmaps/geral?nome=`.
- Núcleo da IA dos estudos movido para `omni_core::roadmaps_ia` (app e engine usam o mesmo); rota nova
  `/roadmaps/ia` no engine: a IA do Mentor responde pelo celular (conta pedida, senão a padrão); cancelar pelo
  celular via `/roadmaps/ia/cancelar` (chave `celular:<chave>`). Cancelado não vira aviso de erro.
- Análises: atividades somam questões/acertos (% acerto) por dia, semana e matéria; minutos delas não entram no foco.
- Pendente: a IA dos Roadmaps (entrevista/plano) no celular ainda não tem tela.

### Estudos: Roadmaps do Enzo + Pomodoro + análises (2026-11-25, sem release)

- Copiados de `EnzoViniski/niski` (MIT, crédito no `LICENSE`): entrevista → plano de etapas diárias com fontes
  reais → aula da etapa → tarefas → cards FSRS (`ts-fsrs` 5.4.2) → caderno revisado pela IA → quiz → XP/estrelas.
  Front em `src/features/roadmaps/`, gravação em `crates/omni-core/src/roadmaps.rs` (`<dados>/roadmaps/`),
  comandos e IA sem tela (`claude -p --no-session-persistence` / `codex exec --ephemeral`) em `src-tauri/src/roadmaps/`.
- Adaptado: sem o navegador embutido do niski (fontes e links abrem no navegador do sistema; `opener:allow-open-url`
  ganhou `http(s)://*`), sem modo foco/pausa de energia, sem o Caderno-estante separado e sem a versão do celular.
- Novo: Pomodoro (`pomodoro.ts`, `TelaDoPomodoro.tsx`) — tempo pelo relógio, pausa automática, pausa longa por ciclo,
  matéria = roadmap ou nome livre, botão no topo da trilha e do estudo, histórico em `<dados>/roadmaps/pomodoros.json`
  (foco interrompido com 1 min+ entra como interrompido), notificação + bipe ao fim.
- Novo: Análises (`analises.ts`, `TelaDeAnalises.tsx`) — dia (meta, foco por hora, x ontem), semana seg–dom
  (barras por dia, linha da meta, x semana anterior) e matérias (tabela: foco total/7 dias, pomodoros, etapas, revisões).
- Lateral: item "Estudos" (abas Roadmaps | Pomodoro | Análises). Testes: `Roadmaps`, `roadmapsDominio`,
  `roadmapsFluidez`, `roadmapsJogo`, `pomodoro` (40 ok) + Rust `omni-core roadmaps` (7) e `src-tauri roadmaps` (4).
- Celular: aba "Estudos" na barra de baixo (`#/estudos`, `/pomodoro`, `/analises`, `/r/<id>`), tela em
  `src/mobile/Estudos.tsx` (carregada sob demanda). Roadmaps do niski (estudar etapa, concluir, cards, revisão,
  caderno; IA só no PC), Pomodoro e Análises iguais aos do PC. Rotas no engine em `mobile_roadmaps.rs`
  (`/roadmaps`, `/roadmaps/{id}/arquivo|conversa`, `/roadmaps/pomodoros`), mesma pasta do app.
- Pomodoro com PC e celular no mesmo arquivo: toda gravação relê e junta as sessões por id (`juntarHistoricos`);
  apagada aqui não volta; ajuste só vence se mudou neste aparelho. Aviso no celular só se as notificações já
  estiverem liberadas. Testes: `EstudosNoCelular` (3), `pomodoro` (9), teste do engine `celular_le_e_grava_...`.
- Pendente: Estudos na web do PC (`src/web/WebApp.tsx`); IA dos roadmaps pelo celular; conferir visual (`npm run dev`).

### Pergunta do Claude 2.1.330 com título errado + build Mac/Linux da v0.7.17 (2026-11-21, sem release)

- Card de pergunta mostrou "New file not yet staged." como título: é o visualizador de diff da própria CLI
  (texto no claude.exe) desenhado junto da pergunta. `mobile.rs::resumo` agora troca título/detalhe pelo
  `AskUserQuestion` do fim do transcript quando todas as opções do agente estão na tela (`corrigir_pela_pergunta`).
- Clique na opção não respondia: a versão da tela (`Interaction::revision`) era o hash da tela toda; painel que
  redesenha em volta recusava todo clique. Com menu na tela, a versão é a identidade do menu (opções, marcações,
  abas respondidas). Testes: `pergunta_usa_o_texto_do_transcript`, `escolha_sobrevive_a_redesenho_em_volta_do_menu`.
- Sonda real (2.1.330): número ainda escolhe direto; rodapé novo "Tab/Arrow keys to navigate"; tela de confiança
  da pasta agora abre em "No, exit" (a sonda ganhou `OMNI_SONDA_TECLAS`). Não reproduzi o painel de diff na sonda.
- v0.7.17: Mac/Linux falharam no CI (Windows ok e liberado). Causa: Rust 1.100 mudou o layout de
  `target/*/build/<pkg>/<hash>/out`; o tauri-build 2.6.3 sobe 3 níveis do OUT_DIR e copia sidecar para
  `build/omni-rag`, que é pasta. `release.yml` fixado em Rust 1.99.1. Mac/Linux só recebem na próxima versão.
  Pendente: `ci.yml` segue em `stable` (só testa, não empacota); voltar o release para `stable` quando o tauri-build tratar.

### Subagente que já terminou ficava "Rodando" na conversa (2026-11-16, publicada na v0.7.17 — só Windows)

- Caso real: web-fetch em EMBUSCADACASAAUTOMATICA. Subagente entrega o relatório por `SubagentHandback`
  (último `stop_reason` = `tool_use`, nunca `end_turn`), então `omni-core/src/subagentes.rs` o achava vivo.
- Agora conta como concluído também: `SubagentHandback` chamado, `finished: true` no `.meta.json`, ou (fora de
  segundo plano) `tool_result` daquele `toolUseId` no transcript do pai. Teste novo no mesmo arquivo.
- Painel de subagentes na conversa (`src/mobile/TrabalhoAoVivo.tsx`): cabeçalho com "N rodando · N no total",
  ícone por tipo (Explore=lupa, web-fetch=globo, Plan=notas, review=bug, resto=robô) que pulsa enquanto roda,
  título = tarefa, linha "estado · tipo · há X min", última ação com ícone da ferramenta, Ver (histórico com
  ícones) e Parar só aquele. Só aparece com algum rodando; concluídos ficam atrás de "Ver concluídos (N)".
- "Ver" vinha vazio: `feed::items` descarta linhas `isSidechain`, e todas as do `subagents/agent-*.jsonl` são.
  Agora `items_do_subagente` e o `FeedCache` aceitam sidechain quando o arquivo está em `subagents/`.
- "Parar" quebrava a sessão: o engine teclava ↓/`x`/Esc no rodapé da CLI e deixava a tela fora do que a
  conversa reconhece ("Entrada do CLI não reconhecida"); o plano B não mandava `Idempotency-Key`. Removida a
  rota `/subagentes/{id}/parar` e a navegação na tela; o botão pede ao agente (`TaskStop`) com chave, na fila
  se o turno estiver em andamento, e fica "Parando…" até o subagente sair de rodando.
- Histórico poluído por `claude -p` de scripts/sites: `history::claude_entry` esconde sessões com
  `entrypoint: sdk-*` que nunca tiveram linha `entrypoint: cli` (retomada interativa volta a aparecer).
  Pendente se pedirem: o mesmo para `codex exec`.
- Arquivo binário (docx citado na conversa) abria no Monaco como lixo, com auto-save podendo corromper.
  `FilePane` detecta byte nulo e mostra "não é texto" + "Abrir no app padrão" / "Mostrar na pasta".
  `opener:allow-open-path` ganhou escopo só de extensões de documento/mídia/arquivo compactado (nada executável).

### Mensagem longa na conversa + Codex em Full Access (2026-11-11, publicada na v0.7.16)

- O campo da conversa (desktop, web, celular) cortava em 16 000 caracteres e o engine recusava
  > 16 000 bytes; por baixo, o limite global de 32 KB do corpo também barrava. Agora
  `PROMPT_MAX_BYTES` = 1 MB (`mobile.rs`), a rota `/prompt` tem limite de corpo próprio (2×, pelo
  escape do JSON) e o `maxLength` do `Composer.tsx` acompanha. Entrega continua numa colagem só.
  Teste: `prompt_longo_passa_e_so_o_acima_de_1_mb_e_recusado`.
- Codex pedia aprovação com "Auto" aceso: o botão só olhava se não estava em Plan, e a sessão abria
  com o `approvals_reviewer = "user"` do `~/.codex/config.toml` (rollout de 02/11 confirma). Agora
  `sem_aviso_de_update` (`main.rs`, por onde passa todo comando do Codex, inclusive reiniciar) põe
  `-a never -s danger-full-access` (= "Full Access" do `/permissions`, decisão do usuário: o
  "Approve for me" ainda perguntava quando a revisão automática recusava), salvo se o comando já
  escolhe política/sandbox. O botão Auto (`AUTO_DO_CODEX`, `interaction.rs`) também escolhe Full Access.

### Modelos do Claude sempre atuais + visual de Servidores e Conhecimento (2026-11-11, publicada na v0.7.15)

- Seletor de modelo do Claude (conversa, agentes e fluxos) lê o registro de modelos embutido no
  executável do Claude Code (`omni_core::modelos_claude`: `{id:"claude-…",family,display_name,
  knowledge_cutoff}`), sem Mythos e sem corte < fev/2025. Cache por caminho+mtime (~0,4 s na 1ª
  leitura, release). Modelo novo (Fable 5.2) aparece quando a CLI atualiza, sem release do OMNI.
  Reserva fixa se a CLI não for achada. Apelidos mostram "hoje Fable 5.2". Ideia descartada: API
  `/v1/models` com o OAuth da conta (mexe em credencial).
- Servidores locais (`ServidoresPanel.tsx` + `servidores.css`): cartão com favicon do projeto
  (`SimboloDoProjeto`), ponto "rodando" pulsando, porta grande em destaque (clicar abre o navegador),
  ações sempre visíveis no pé do cartão, e modal de parar com animação (ondas → arco girando → check), erro com "tentar de novo".
- Conhecimento (`ConhecimentoView.tsx` + `conhecimento.css`): números no topo, interruptores em
  cartão (checkbox nativo por baixo), área de soltar com os tipos em chips, busca com ícone, arquivos
  em grade com ícone do tipo e barra de importação.
- Web/celular "Muitas sessões abertas": o teto (`MAX_SESSOES`, `mobile.rs`) contava toda entrada
  `Live`, inclusive aba parada (processo morto fica no mapa). Com 16 rodando + 51 paradas travava
  abrir/retomar/bifurcar. Agora `cabe_mais_uma_sessao` conta só `pid` vivo e o teto foi a 40.
- Web: clicar num projeto da lateral só reordenava "Abertas no PC" (parecia não fazer nada). Agora
  é filtro (`filtroProjeto`, `WebApp.tsx`): "Todos" + projetos com `aria-pressed`; Abertas, Conversas
  (todas do projeto, sem o corte de 6) e a pesquisa respeitam. Um filtro só para Conversas e
  Histórico (o select do Histórico usa o mesmo estado), guardado em `sessionStorage`
  (`omni-web-filtro-projeto`). Projetos ordenados pela última atividade; parados > 30 dias (sem
  sessão aberta, não filtrados) ficam em "Mais N projetos parados".
- Fork no web mostrava o trabalho (subagentes/comandos) da original: antes da 1ª mensagem o fork
  não tem arquivo próprio e `transcript_do_claude` (`mobile.rs`) caía no segmento copiado da
  original. Agora ignora segmento com `historico_ate_ms`. Bifurcar ganhou aviso "Criando o fork…"
  (`CriandoFork`, `role=status`) no campo da conversa e na lateral do web.
  Pendente (decidido para depois): pesquisa no texto das conversas no web via `buscar_no_historico`
  (omni-rag, hoje só Claude).
  Cabeçalho da conversa mostra o ícone do projeto (`IconeDoProjeto`) junto do nome.
- Pendente: `cargo check -p omni-agents` falha local no `whisper-rs-sys` (build nativo do ditado),
  alheio a estas mudanças; o engine compila. Visual não conferido em print.

### Correções pós-0.7.13 (2026-11-08, v0.7.14 — publicada e liberada)

- Texto `// selectable: no desktop…` aparecia em toda bolha: comentário JS virou filho do JSX quando a
  bolha ganhou o `ImagensDaBolha.Provider`. Virou `{/* */}`; `ImagemCitada.test.tsx` trava.
- Aba de agente aberta sem conversa ligada (Retomar antigo, "ainda não tem uma conversa registrada"):
  `conversations::vincular_sessao` liga pelo id de `--resume`/`--session-id`/`resume`, no spawn e ao
  restaurar sessões do `sessions.json`. Teste `sessao_sem_conversa_se_liga_pelo_id_que_retoma`.
- Removido o "Ver terminal ao vivo" da conversa (pedido do usuário); `TrabalhoAoVivo` só mostra subagentes.

### Release v0.7.13 (2026-11-08)

- Publicada e liberada (`latest.json` responde 0.7.13). Leva tudo abaixo marcado "sem release" de
  2026-11-05 a 2026-11-08: Codex vazio, Nova conversa na web, Retomar do Histórico, fork do Eduardo
  (Conhecimento/omni-rag, parada confiável), subagentes, terminal ao vivo, imagens e "O contexto mudou".

### Enter logo depois do turno dava "O contexto mudou" (2026-11-08, v0.7.13)

- Desde o item 5 do fork, `settle` declara a conversa parada assim que o spinner some, com a CLI ainda
  redesenhando (resposta final, gancho de fim). O `If-Match` do prompt chegava com a versão velha: 412.
- Correção (`MobileApp.tsx`, `post`): no 412 do prompt, relê a timeline e repete uma vez se a CLI
  ainda aceita prompt; com pergunta/aprovação na tela continua recusando. Teste em `WebApp.test.tsx`.

### Imagem citada pelo agente não aparecia em conversa que trocou de conta (2026-11-08, sem release)

- Sintoma: o agente citou `![…](C:\…\previa-conversa.png)`, a timeline marcava `imagens: 1`, mas a
  rota `/conversas/{id}/imagens/{n}/{k}` dava 404 e a bolha mostrava "Imagem indisponível".
- Causa: `n` é a posição na timeline (ordenada por hora, com os avisos "Conta trocada"), e
  `feed::imagem` contava as linhas do `.jsonl`. Toda conversa que trocou de conta perdia as imagens,
  inclusive as coladas pelo usuário.
- Correção: a rota pega o item `n` de `itens_cached` (a mesma montagem da timeline), e `feed::imagem`
  acha esse item no transcript pelo conteúdo. Teste: `aviso_de_troca_entra_pela_hora_e_nao_fica_preso_no_fim`.
- Visual (`Chat.tsx`, `mobile.css`): cartão no desenho do bloco de código, com o nome do arquivo na barra
  (a rota devolve `caminho`) e "ampliar". `![x](C:\…)` não vira mais ícone quebrado no texto. Clicar no
  caminho da imagem citado no texto abre a mesma imagem ampliada (o painel de arquivo recusa o que fica
  fora do projeto). `pareceArquivo` aceita caminho absoluto com espaço. Teste: `ImagemCitada.test.tsx`.

### Do fork do Eduardo (2, 3, 5, 7) + subagentes e terminal na conversa (2026-11-08, sem release)

Fork `eduardorarruda/OMNI-AGENTS`, branch `feat/conversas-por-projeto` (base `df2a609`), trazido por partes; feito
em Mac, foi portado para Windows. Ficaram de fora: 1, 4 (tarefas externas), 6 (conta do gh), 8, 9 e a retomada
do Histórico dele (a nossa reusa a conversa existente).
- [x] **5 Parar confiável** (`interaction.rs`/`mobile.rs` dele): `turno_na_tela`, `campo_parado`,
  `turno_visto_em_ms`; o Parar manda Esc e, no Claude com agente em segundo plano, um Ctrl+C só; responde
  `parou` e o chat avisa se o agente seguiu. Telas dos testes são sintéticas (2.1.318 segundo ele), não do acervo.
- [x] **2/3/7 crate `omni-rag`** (base FTS5, memória com ganchos, MCP com base/histórico/memória/fluxos), sem
  `tarefas`. Porte Windows: em vez de `claude mcp add` global via `$SHELL` e ganchos só fora do Windows, o engine
  (`extras_do_claude`) põe `--settings` (ganchos) e `--mcp-config` (servidor `omni`) só no `claude` interativo
  que o OMNI abre — toda conta, sem mexer em `.claude.json`. Interruptores = arquivos-marca ao lado do
  `base.db` (`memoria.desligada`, `mcp.desligado`). Binário vai ao lado do engine (`build-engine.mjs`,
  `externalBin`). Tela Conhecimento na lateral. 49 testes do crate passam no Windows.
- [ ] Não testado de ponta a ponta numa sessão real (ganchos e MCP rodando no Claude). Conferir no `npm run dev`.
- Limites: a passada da memória chama `claude` pelo PATH (instalação nativa `claude.exe`; a do npm, `.cmd`, não
  acha). O MCP fala com o engine instalado (porta 47321) mesmo no dev. O processo da passada pode segurar o
  gancho `Stop` até o timeout de 5 s no Windows (herança de handle).
- [x] **Subagentes na conversa** (`omni_core::subagentes`, rotas `/conversas/{id}/subagentes[/{agente}]`,
  `TrabalhoAoVivo.tsx`): lista com estado (rodando/concluído/parado), última ação e o histórico de cada um.
- [x] **Parar um subagente** (`POST /conversas/{id}/subagentes/{agente}/parar`, `parar_subagente_na_tela`): pelo
  painel abaixo do campo — ↓ até a linha selecionada (`❯ ◯ <tipo>  <rótulo>`) conter a descrição, `x`, Esc.
  Comprovado em sessão real (2.1.319, haiku, 2 subagentes com `ping -n 150`): `x` na linha do B parou só o B
  (meta `stoppedByUser`, "Waiting for 1 background agent"), o A seguiu. Quantos ↓ varia (shells em segundo plano
  ganham um item antes do `main`), por isso lê a tela a cada passo. O rótulo muda com o trabalho ("Running
  150-packet…"): sem achar, a página cai no pedido ao agente (`TaskStop` com o id). Telas no acervo
  (`claude.nada.painel-subagentes-*`). Achado: `sleep` longo o Claude joga para segundo plano, e o subagente
  "termina" o turno esperando — `x` nessa linha só dispensa a linha.
- Captura: o PTY próprio não funciona no sandbox do Claude Code (ConPTY só devolve o `ESC[6n`); a sonda
  dirigiu um terminal temporário pelo engine instalado (`spawn_terminal`/`snapshot`/`write_terminal`).
- [x] **Terminal ao vivo na conversa**: botão "Ver terminal ao vivo" (reusa `TerminalEspelho`).

### Retomar do Histórico deixava a aba Conversa em erro (2026-11-08, sem release)

- [x] Caso real (ROBLOX, `claude --resume b344ba24…`): sessão `terminal-…-78` com `conversation_id: null`, embora a
  conversa `conv-30c483a4…` com o mesmo id externo existisse; a aba Conversa dizia "ainda não tem conversa
  registrada" e "Tentar de novo" nunca resolvia. `resumeHistory` (`App.tsx`) não ligava conversa. Agora reusa a
  conversa do índice com o mesmo `external_session_id`, ou `beginConversation` com o comando de retomada, e
  `attachTerminal`. `resumed_session_id` aceita `codex resume <id>` (o Codex retomado grava o id e acha o rollout).
  Timeline do transcript lida sem erro (4,8 KB). A aba já aberta segue quebrada: reabrir pelo Histórico.

### Web: Nova conversa perdia o foco do Nome e voltava a conta para Automática (2026-11-07, sem release)

- [x] `NovaConversa.tsx`: o efeito que foca o agente dependia de `onFechar`; a lista atrás atualiza, `onFechar` novo,
  foco ia para o botão do agente e o espaço digitado o "clicava" (`setConta("")`). Foco agora só ao abrir.
  Teste `src/test/NovaConversa.test.tsx`.

### Conversa do Codex vazia, sem ações nem histórico (2026-11-05, sem release)

- [x] Print do usuário (outro PC, `gpt-5.6-sol`): terminal com "Ran …" e resposta, Conversa em "Nenhuma mensagem
  ainda" = zero rollouts casados. Causa provável (não vi o rollout de lá): o casamento exigia `session_meta` a ≤90 s da
  abertura do agente; primeiro prompt minutos depois ficava de fora. `codex_candidatos` agora aceita qualquer rollout
  da pasta depois da abertura (−90 s) e antes do fim do segmento (sem fim gravado: 12 h, para segmento esquecido
  não roubar conversa de dias depois), e o mais cedo vence. Teste em
  `codex_descobre_o_rollout…`. Se continuar vazio, pedir o `session_meta` (1ª linha) do rollout daquele PC.

### Fundo animado gastando ~20% de CPU (2026-11-05, v0.7.12)

- [x] WebView do OMNI medida em ~19% de CPU + 6% de GPU (engine 3%). Causa: o fundo WebGL redesenhava a tela cheia a
  60 fps sempre — fora de foco e até com movimento desligado (só congelava a imagem). `FaultyTerminal.tsx` (o fundo em
  uso nesta máquina) e `GradientWaves.tsx` (o padrão): 30 fps, param fora de foco (último quadro fica; voltam no
  `focus`), um quadro só pausado/velocidade 0; GradientWaves também dpr 1 e relógio que não pula ao voltar. Marcado
  `OMNI:` e anotado no `registry.tsx`. Não medido no app depois (precisa de `npm run dev` ou release).
- [x] Fundo estático + agente trabalhando ainda dava ~21% (renderer 10%, GPU 7%); com animações desligadas, 7%. Causa:
  animações CSS infinitas de `box-shadow`/`drop-shadow`/`conic-gradient` repintam todo quadro (e refazem o desfoque da
  lateral de vidro). Decorativas passaram a `steps(N)` (index/fluxos/web/mobile/agentes/tarefas .css) e tudo pausa com
  a janela fora de foco (`main.tsx` marca `data-foco`; regra no fim do `index.css`). Typecheck + testes focados ok;
  não medido no app.
- Outros fundos (`FloatingLines` etc.) seguem a 60 fps: aplicar o mesmo se alguém usar.

### Codex, início com o Windows, conta nos fluxos e arrasto da janela (2026-11-05, v0.7.12)

- [x] Codex `.jsonl.zst`: `omni_core::abrir` descompacta (ruzstd, puro Rust: o `zstd` em C mudava as features do `cc`
  e forçava recompilar o whisper, que pede cmake) para `%TEMP%/omni-agents-zst/<tamanho>-<nome>.jsonl` e devolve `File`;
  todos os leitores de transcript passam por ele. `rollouts()` lista o `.zst` só sem o `.jsonl` irmão;
  `resolve_transcript`/`validated` aceitam o ponteiro `.jsonl` que virou `.zst`; a troca de conta copia descompactado.
  Teste `rollout_compactado_e_lido_e_listado_no_lugar_do_jsonl`; sonda `sonda_rollout_zst_real` (ignorada) abriu um real.
- [x] Reiniciar conversa Codex retoma: `comando_ao_reiniciar` acrescenta `resume <id>` quando o índice já tem rollout
  (`sessao_com_rollout`, testado). Cursor já era detectado (`executavel` → `node`) desde a 0.7.10: item velho tirado.
- [x] Limpeza de conversas antigas manda para a Lixeira no Windows (`armazenamento::descartar` → `mestra::para_lixeira`;
  em teste e fora do Windows apaga). Textos da tela atualizados.
- [x] "Iniciar com o Windows" (Configurações → Geral, desligado por padrão): `src-tauri/src/inicio_com_windows.rs` grava
  `HKCU\...\Run` "OMNI AGENTS Engine" = `"<app>" --so-engine`; com a flag o app só roda `ensure_engine` e sai (o engine
  é binário de console: direto no Run abriria janela). Quoting do `reg add` conferido numa chave de teste.
- [x] Fluxos: campo **Conta** na etapa de agente (`config.conta`, por cima da do modelo de agente). `escolher_conta`
  pula conta sem login ou em 100% (`automatico::esgotada`, uso gravado); erro de limite (`eh_limite`) marca a conta e
  recomeça a etapa na próxima com uso, com aviso na atividade. Teste `conta_da_etapa_pula_esgotada_e_troca_no_limite`.
- [x] Janela grudando no ponteiro ao clicar na barra superior com o app fora de foco: o `data-tauri-drag-region` pedia o
  arrasto no clique e o pedido chegava ao Windows com o botão já solto. `TitleBar` agora só chama `startDragging`
  quando o mouse anda ≥3 px com o botão apertado (`data-arrastar`). Teste em `TitleBar.test.tsx`. Não visto no app real.
- Testes: core 100, engine 130, front 502 (+1 de ritmo do `TerminalPane` que só falha na suíte cheia, passa sozinho).

### Criar fluxo a partir de uma conversa (2026-10-25, v0.7.8)

- [x] "Criar fluxo com IA" ganhou o seletor **Basear numa conversa** (`DialogoDeFluxoComIa`, `src/features/fluxos/FluxosView.tsx`):
  lista as conversas do projeto aberto (`conversasDoProjeto`/`listarConversasParaFluxo` em `fluxosService.ts`) e manda o
  mesmo pacote do "Exportar" (`GET /conversas/{id}/exportar`, sem segredos) como "Conversa de referência" (`pedidoComConversa`).
  Com conversa escolhida a descrição fica opcional.
- [x] `crates/omni-core/prompts/criar-fluxo.md`: regras da conversa de referência e o nó `comando` + `na_pasta_do_projeto`,
  que faltavam no prompt.
- [x] Teste: `src/test/FluxoDeConversa.test.ts`.
- Próximo (se pedir): botão "Virar fluxo" direto no menu da conversa; pacote com todos os pedidos do usuário.

### Faxina de documentação + acervo de telas + aprovação remota + ramos paralelos (2026-10-25, v0.7.8)

- [x] `CLAUDE.md` reescrito para o OMNI (o anterior era quase todo do CAMPS-UTILS). Roadmap antigo arquivado em
  `roadmap-historico.md`; este ficou só com pendências e entregas novas.
- [x] Acervo de telas das CLIs: `crates/omni-engine/tests-fixtures/telas/<cli>.<esperado>.<nome>.txt` + teste
  `telas_do_acervo` (`interaction.rs`) + `OMNI_SONDA_SALVAR` na `sonda_aprovacao` grava capturas novas direto lá
  (`LEIA.md` na pasta). Achado: a tela de aprovação do Codex também casa como menu — inofensivo, `capabilities` só
  procura menu sem aprovação, e o teste segue essa regra.
- [x] Aprovar/recusar fluxo pela web e pelo celular: `src/mobile/AprovacoesDeFluxo.tsx` (lê `/fluxos/execucoes` a cada
  5 s, mostra a pergunta e a saída da etapa anterior), no início do celular e em "Precisa de você" da web. CSS
  `.aprov-fluxo*` em `mobile.css`. Teste: `src/test/AprovacoesDeFluxo.test.tsx`.
- [x] Ramos paralelos nos Fluxos: `executar` tira a fila inteira e roda cada passo numa thread (`std::thread::scope`);
  processos por `<execução>/<nó>` (pausar/cancelar matam todos); ramo irmão parado numa aprovação não invalida o
  trabalho dos outros; só conclui quando nenhum nó está rodando. Nó novo **Juntar** (`TipoDeNo::Juntar`,
  `antecessores`/`saida_do_juntar` em `omni-core/src/fluxos.rs`; editor, cor e prompt de criação). Testes:
  `ramos_paralelos_rodam_juntos_e_o_juntar_espera_os_dois`, `juntar_precisa_de_dois_ramos_e_entrega_cada_saida_com_o_titulo`.
- Limite: ramos paralelos dividem o mesmo worktree. Próximo, se doer: worktree por ramo + merge no Juntar.
- Precisa de `npm run dev` (engine recompila) para valer; app instalado só na próxima release.

### Diálogo de Resume + "não reconhecida" depois do /compact (2026-10-25, v0.7.8)

- [x] "Resume this conversation?" (conversa ociosa e grande) e "Resume from summary" travavam a sessão (menu sem
  número). Os dois respeitam `resumeReturnDismissed` no `.claude.json` da conta (achado no binário da 2.1.310): o
  engine grava `true` antes de abrir a CLI (`compartilhar_extensoes` → `garantir_verdadeiro`, `crates/omni-engine/src/main.rs`).
  Só em arquivo existente (criar vazio faria pedir login).
- [x] `ready`/`sobra_no_campo`/diagnóstico do Antigravity procuravam "esc to cancel" na tela inteira: o aviso
  "● Usage limit reached · … · esc to cancel" no histórico travava o campo vazio depois do /compact. Agora só na área
  do turno e fora das falas `●`/`⏺` (`cancelavel`, `interaction.rs`). Teste `esc_to_cancel_do_historico_nao_trava_o_campo`.
- Compactação aos 400k não rodou naquela sessão porque o processo era anterior à v0.7.3 (env
  `CLAUDE_CODE_AUTO_COMPACT_WINDOW`) e depois bateu o limite de uso (compactar também gasta limite). A env segue válida na 2.1.310.

### Troca de conta e compactação automáticas no engine (2026-10-26, v0.7.8)

- [x] Saíram do `TerminalPane` (só rodavam com a aba aberta no desktop) para `crates/omni-engine/src/automatico.rs`, um
  laço de 2 s sobre as sessões vivas: vale com a janela fechada e para quem usa só web/celular, e não manda duas vezes
  com duas janelas abertas.
  - Limite de uso (`meta.notice == "usage_limit"`) → outra conta autenticada da mesma IA que não esteja em 100%
    (`mobile::trocar_de_conta` = o `reabrir_com` do botão; mesma sessão, transcript vai junto). Sem conta: tenta de novo a
    cada 30 s.
  - No meio da tarefa: `/compact` (se `depois_da_troca` e a conversa tem 150k até a janela) e "continue", pela fila
    (`mobile::enfileirar_sozinho`), esperando o campo ficar livre.
  - Antes do limite: Claude acabou de parar (≤3 min), conta ≥ `limiar` % → `/compact` nesta conta, uma vez por janela de
    uso, só com a conversa entre metade da janela e a janela.
  - Ressalva aplicada: na janela ou acima o próprio Claude compacta (`CLAUDE_CODE_AUTO_COMPACT_WINDOW`), então o OMNI não
    manda `/compact` ali (seria pagar duas vezes).
- [x] `restart_session` zera `turnos_iniciados`: o aviso de limite que o `--resume` reexibe é histórico e não dispara outra troca.
- [x] Selo da aba: campo novo `automatico` em `TerminalSession` (`omni-protocol`), o front só mostra. Saíram do front
  `autoFailover`, `talvezContinuar`, `talvezCompactarAntes`, `selectFailoverProfile`/`exhaustedUntilMs`/
  `usageLimitResetAtMs` e o teste `terminalService.failover.test.ts`; regras testadas em `automatico.rs`.
- Perdeu: o aviso "conta X disponível" no horário do reset (a conta volta ao rodízio igual, só sem selo).
- Precisa de `npm run dev` para valer; app instalado só na próxima release.

### Cursor neon fora do lugar com texto longo (2026-10-26, v0.7.8)

- Passando de 10rem o campo liga a barra de rolagem e o texto quebra antes; o espelho que mede o cursor
  (`CursorNeon.tsx`) usava a largura cheia, então o cursor aparecia numa linha e a letra entrava em outra.
  Agora o espelho usa a largura útil (`clientWidth`, sem a barra).

### Parar logo depois de enviar deixava o texto no campo da CLI (2026-10-27, v0.7.8)

- O `/parar` saía na primeira leitura com o campo vazio; clicando rápido, a CLI ainda não tinha devolvido o
  prompt (ou a colagem ainda chegava), o texto aparecia depois e a conversa ficava "não reconhecida". Agora
  só sai com o campo livre por ~1,5 s seguidos (máx. 7,5 s), apagando o que voltar nesse meio-tempo.

### Servidores locais na lateral (2026-10-27, v0.7.8)

- Aba nova "Servidores locais" (`ServidoresPanel.tsx`, `src-tauri/src/servidores.rs`): de que projeto é cada
  localhost rodando no PC, agrupado por pasta (Next abre 2 portas = 1 linha), com tipo (Vite, Next, Django…).
- Filtro: só programa de dev (node, python, bun…) rodando script de dentro de pasta com `package.json` (ou
  parecido); caminho em `Program Files`/`AppData`/`.vscode` não conta. No PC real: 37 portas → 4 projetos.
- Apelido por pasta (localStorage, a porta muda entre execuções), abrir no navegador (`http://localhost:*`
  liberado no opener) e derrubar com confirmação (`taskkill /T /F`). O comando recebe a pasta e relê a
  lista: nunca mata PID vindo da tela. O próprio OMNI em `npm run dev` fica sem botão.
- Só desktop e só Windows (Get-NetTCPConnection + Win32_Process). Pendente: Mac/Linux (`lsof`); servidor sem
  caminho no comando (`python manage.py` relativo) não aparece; ligar com a aba do terminal do OMNI que o abriu.
- Testes: `servidores.rs` (leitura real encurtada), `ServidoresPanel.test.tsx`; diagnóstico ignorado
  `servidores_deste_pc`.

### Conta extra sumindo da lista (2026-10-27, v0.7.8)

- Causa: `list_profiles` gravava o `profiles.json` a cada leitura, e várias leituras rodam juntas. No Windows,
  ler no meio do `rename` de outra gravação falha; a leitura caía no padrão vazio e a gravação seguinte
  apagava as contas extras (a pasta e o login ficavam intactos). Aconteceu com a `emailuber` no app instalado.
- `src-tauri/src/profiles.rs`: trava única de leitura+gravação; leitura com erro tenta de novo e nunca grava
  em cima; `list_profiles` só grava quando algo mudou; pasta `profiles/<provider>/<id>` com login e sem
  registro é readotada (teste `conta_orfa_com_login_volta_para_a_lista`).
- App instalado: entrada da `emailuber` devolvida à mão ao `profiles.json` (backup `.bak-2026-10-27`).

### Celular com acabamento novo (2026-10-27, v0.7.8)

- `src/mobile/mobile.css`: camada "Acabamento do celular" no fim, só dentro de `.m-shell` (a visão Conversa do PC
  não muda). Sai a sombra preta deslocada; entram superfícies em degradê, filete do tema, halo e grade de fundo,
  barra de cima em vidro com filete, cartões com trilho de status e brilho, busca com lupa.
- `src/mobile/MobileApp.tsx`: `Saudacao` no início (bom dia/tarde/noite, data, frase do que espera você) com os
  três números ganhando ícone; `Secao` com ícone, contagem e filete; projeto com monograma em 8 tons fixos por
  nome (`corDoNome`) e ponto verde quando há agente ativo; na conversa, a IA aparece ao lado do título com anel na
  cor do estado (`TopBar` ganhou `marca`). Conferido em print com o engine instalado.
- Pendente: favicon do projeto também no celular (precisa de rota no engine servindo o arquivo).

### Imagem anexada volta a aparecer como imagem (2026-10-29, v0.7.9)

- Causa: a CLI nova do Claude embrulha o colado em `<pasted_content>` e não troca mais o caminho da imagem
  anexada por `[Image #N]` (até 21/10 trocava). Sem bloco de imagem no transcript, a bolha só mostrava o cartão "image.png".
- `crates/omni-core/src/feed.rs`: `anexos_de_imagem` lê a lista `[Anexos enviados pelo OMNI]` da mensagem do
  usuário; imagem que existe conta em `Item::imagens` (depois das coladas) e a rota `/conversas/{id}/imagens/{n}/{k}`
  serve o arquivo. Caminho solto digitado continua texto.
- `src/mobile/Chat.tsx` (`MessageBubble`): imagem já servida como imagem não vira cartão também.
- Engine mudou: o app instalado só pega na próxima release (`npm run dev` já mostra).

### Ícone real de MCP, plugin e conector, também na conversa (2026-10-27, v0.7.8)

- `src-tauri/src/icones_remotos.rs` (`icone_da_extensao(destino, nome)`): MCP remoto → `initialize`/`serverInfo.icons`;
  senão favicon (`<link rel=icon>`/apple-touch, depois `/favicon.ico`) do host, da marca pelo nome (lista: `stitch` →
  stitch.withgoogle.com, notion, vercel…) e do domínio pai. Plugin manda `pacote:<site>` (homepage/repo/autor do
  manifesto, `omni_core::extensoes::site_do_pacote`): homepage da marca → favicon; `github.com/<dono>` → avatar.
  Conector: mapa de nomes ou `<nome>.com`. MCP local sem marca conhecida não vai à rede.
- Salvo em `<engine>/icones/` como imagem (`stitch-1a2b3c4d.png`); "não achei" = `.sem-icone`, refeito em 1 dia.
  `icones/nomes.json` liga chave por nome (`mcp:stitch`, `plugin:vercel`, `conector:gmail`) ao arquivo.
- Conversa: `chaveDaFerramenta("mcp__stitch__…")` → ícone da marca na linha de ação (`Chat.tsx`, `IconeDaAcao`).
  PC: `icone_da_ferramenta(chave)` (salvo, senão acha a extensão na lista e busca). Web/celular: `GET /extensoes/icone?chave=`
  no engine, só lê o salvo (`omni_core::extensoes::icone_conhecido`, inclui logo de plugin) — aparece depois que o PC buscou.
- Deps `reqwest` (`rustls-no-provider`) + `rustls` (ring) + `base64`: as do updater, lock sem crate nova.
- Engine mudou (rota nova): o app instalado só pega na próxima release.

### Favicon como símbolo de projeto e workspace (2026-10-27, v0.7.8)

- `src/features/projects/iconesDoProjeto.ts`: varre o projeto (4 níveis, sem build/ocultas/`dist-*`) atrás de
  favicon/icon/logo/apple-touch; ordem: favicon, mais raso, svg/png antes de ico. Cache por pasta na sessão.
- `Project.icone` (caminho escolhido, `null` = pasta, sem campo = primeiro achado) e `WorkspaceState.icone`
  (favicon escolhido de um dos projetos, `null` = caixa, sem campo = o do primeiro projeto que tiver favicon;
  `useIconeDoWorkspace`). Janelas Abrir/Gerenciar workspaces também mostram os símbolos. Ações `SET_PROJECT_ICON` e `SET_WORKSPACE_ICON`.
- `src/components/EscolherIcone.tsx`: avatar da lateral vira botão (lápis no hover) e abre um popover ao lado da
  lateral, no desenho do painel de Uso: opções fixas (Automático/Ícone de pasta ou Caixa padrão) e grade de
  favicons por projeto, com o atual marcado, entrada em cascata. CSS `.icone-*` no fim do `index.css`.
- Conferido em print com as pastas reais do OMNI-AGENTS e do STUDYRATS. Testes em `iconesDoProjeto.test.tsx`.

### Configurações → Agentes reorganizada (2026-10-27, v0.7.8)

- Na linguagem da lateral: uma faixa por IA (antes colunas desencontradas), contas lado a lado dentro dela,
  sem borda colorida por estado; cor do tema como destaque, estado em pontinho que pulsa, avatar com
  iniciais e o degradê da lateral, mestra com filete dourado. Reautenticar virou ícone (cartão estreito);
  Cursor sem medidor de uso (não tem). Compactação em linhas: explicação à esquerda, escolha compacta à
  direita (`ag-ajuste`). Conferido em prévia com dados falsos (escuro e claro), não no app rodando.

### Web do PC reorganizada + tarefas no engine (2026-10-28, v0.7.8)

- Coluna da direita saiu: "Precisa de você" (aprovações de fluxo + pedidos) mora no topo da lateral, com
  avatar do agente, pontinho de estado e o projeto. "Abertas no PC" do projeto em grupos: Pedindo você /
  Trabalhando / Paradas.
- Até 3 conversas do mesmo projeto lado a lado (`+` no cartão, endereço `#/c/a,b`); cada uma com
  cabeçalho, Conversa/Terminal e fechar próprios; a focada tem filete neon e manda no uso do topo.
  Conversa de outro projeto substitui a divisão.
- Topo: só o uso da conversa focada, Tarefas (mesmo popover do app) e Panorama (`#/panorama`, o
  componente do app com um workspace "PC" montado das conversas/terminais vivos).
- Tarefas moram no engine (`GET/POST /tarefas`, `tarefas.json`, máx. 500): app, web e celular veem a
  mesma lista; o localStorage virou cache, migrado uma vez na primeira leitura.
- Tela estreita (celular abrindo a web): uma coisa por vez — lista ou o que foi aberto, com voltar.
- Conferido em prévia com engine de mentira + conversas falsas (1600px e 600px), não no app rodando.
  Pendente: o celular (`index.html`) não ganhou passe visual novo nesta rodada.

### Release v0.7.8 (2026-10-28)

- Publicada: commit `177f823`, tag `v0.7.8`, `latest.json` respondendo 0.7.8. Entregas acima marcadas v0.7.8.
- Instalador NSIS com visual novo (`src-tauri/installer/sidebar.bmp` 164x314 e `header.bmp` 150x57, gerados com PIL a
  partir de `icons/icon.png`), ícone do app e idioma `PortugueseBR` (`bundle.windows.nsis`). Compilado localmente; telas
  do instalador não conferidas rodando.

### Ícone do projeto igual ao do workspace (2026-10-28, v0.7.9)

- Linha do projeto na lateral ganhou o botão de imagem "Trocar ícone" (`Sidebar.tsx`, `pedidosDeIcone`), como a do workspace;
  o seletor do projeto (`AvatarDoProjeto`, prop `vizinhos`) oferece também os favicons dos outros projetos do workspace.
  Teste em `iconesDoProjeto.test.tsx`.

### Menu das Configurações em grupos (2026-10-28, v0.7.9)

- `SettingsView.tsx`: seções com `grupo` (Preferências, Inteligência artificial, Dados e acesso, App), rótulo com fio entre
  grupos; Atalhos foi para Preferências. CSS no fim do `index.css`: ícone sempre aceso em avatar com degradê (cheio no item
  aberto), título e descrição maiores, item aberto com degradê/anel/brilho da lateral. Conferido em prévia, não no app.

### Tela de Acesso remoto refeita (2026-10-28, v0.7.9)

- `MobileSettings.tsx` + bloco `remoto-*` no fim do `index.css`: cabeçalho com brilho e "N de 4 prontos"; passos em linha
  do tempo (número no trilho, fio verde nos feitos, passo atual com anel e chip "agora"); modos Direto/HTTPS como cartões
  com ícone (radio `sr-only`, foco no cartão); celular e computador em cartões com ícone. Textos e fluxo iguais; testes
  passam. Conferido em prévia com dados falsos, não no app.
- 2ª passada: QR agora é SVG próprio (`QRCode.create`): pontos, olhos de canto levemente arredondado, miolo vazio para a
  logo, moldura em degradê com brilho pulsando, cantos de mira e linha de leitura (some com reduced-motion). **Raio do
  olho ≤ 0,6 módulo**: com 0,8+ o OpenCV não acha mais o QR (testado). Os dois QRs (acesso e Authy) decodificam na captura.
  Botões da tela viraram `Acao` (ícone + texto; o principal cheio com degradê e brilho); links em caixa tracejada.
- Secundários do `Acao` com o contorno preto + sombra deslocada do `.btn`. Depois, o mesmo visual em **todo `.btn` dentro de
  `.settings-conteudo`** (CSS sem camada no fim do `index.css`): neutros com contorno preto, brilho e leve subida no hover;
  `btn-primary` e segmentado selecionado (`aria-pressed`) em degradê da cor do tema com brilho. Fora das Configurações nada muda.

### Sobre: confirmação do reset e uma nota de versão por vez (2026-10-28, v0.7.9)

- "Restaurar configurações padrão" agora abre `Modal` de confirmação (antes restaurava direto). Explica que só preferências
  voltam; projetos, workspaces, conversas e contas ficam.
- Novidades mostra só a versão instalada (`getVersion`; sem ela, a mais recente). `Select searchable` troca a versão (busca
  por número/data); selos "instalada"/"mais recente", lista com marcadores na cor do tema. Teste: `src/test/sobre.test.tsx`.

### Lateral: Recentes (mini histórico) e projeto na conversa (2026-10-28, v0.7.9)

- `RecentesConversas.tsx`: abaixo de CHATS, as 6 conversas mais novas do Histórico (Claude + Codex, todos os projetos), sem
  as já abertas (`external_session_id`). Ícone do projeto no canto do avatar do agente, projeto e conta na 2ª linha; clique
  retoma via `resumeHistory` do App (prop `onResumeHistory`); "Ver histórico completo" abre o Histórico.
- `ProjetosContext` (`features/projects/projetosContext.ts`, provido no App): acha o projeto (e o ícone escolhido) por pasta.
  Topo da aba de conversa mostra ícone + nome do projeto (some o nome em aba estreita).
- CSS: linhas da lateral com leve deslize no hover, avatar acende, item ativo com anel e brilho. Teste: `RecentesConversas.test.tsx`.

### Lateral e Histórico: ícone do projeto em todo lugar, sem "projetos" aleatórios (2026-10-29, v0.7.9)

- CHATS também tem o ícone do projeto no canto do avatar (`IconeDoProjetoDaSessao`, por `session.cwd`). Cabeçalhos das seções
  (`.lateral-secao`) com fio na cor do tema; selo do projeto acende no hover/ativo.
- Histórico: `pastaDoProjeto` (historyService) junta conversas de subpastas descartáveis no projeto pai — o DOMUS-ADPILOT roda
  o Claude em `.worker-data/videos/<uuid>`, e cada uuid virava um "projeto". Regra: projeto do OMNI mais fundo que contém a
  pasta; fora deles, corta na primeira pasta oculta. Filtro com ícone + "N conversas", projetos do OMNI primeiro, busca a partir
  de 7 opções; linha com selo do projeto e "subpasta"; detalhe com ícone. Travado (Novo agente) segue pasta exata (o `--resume`).
  Teste: `historyService.test.ts`.

### Web: histórico com renomear, fork, datas e filtros novos (2026-10-29, v0.7.10)

- "agora" falso: `atividade()` (mobile.rs) usava `last_activity_at_ms`, que sobe a cada redesenho da TUI; agora usa `attention_at_ms` (último evento real) e a atividade do terminal só trabalhando. `haQuanto` virou "agora / 12 min / 14:20 / ontem / seg / 2 out / 20 dez 2025", com a data completa no `title` (teste `haQuanto.test.ts`).
- Renomear na lista (lápis no hover ou F2, edição no cartão). Conversa só do histórico da CLI entra no índice (`adotar_do_historico`, mesmo id da retomada, data da última mensagem) antes de ganhar o nome; id desconhecido agora dá 404.
- "Precisa de você" da web sem status: os itens só tinham um pontinho. `ItemLateral` ganhou `data-status` e a etiqueta (finalizado/aprovar/interrompido) com a barra na cor, como os cartões. Conferido com os dados reais do engine instalado.
- Fork também de conversa fechada: `origem_do_historico` monta a origem pelo plano de retomada, sem reabrir a original. O botão aparece em toda conversa Claude/Codex.
- Ações do cartão (renomear, bifurcar, abrir ao lado) num grupo que desliza no hover; busca e filtro de projeto do histórico no padrão novo (lupa, limpar, seção "Projetos", ícone em caixa, total em "Todos", contador de encontradas); cartões entram em cascata e a lista reanima ao trocar o projeto. Histórico do app (desktop) também ficou com linhas finas.

### Web: lateral premium igual à do app (2026-10-29, v0.7.10)

- Bloco "Lateral premium" no fim do `web.css`, só dentro de `.w-lateral`: conversas (`m-card`, que já trazia `data-status`), "Precisa de você" e projetos com o mesmo fio de luz, reflexo, avatar em vidro 26px, barra de status luminosa, anel girando em quem trabalha e brilho pulsando em quem pede aprovação. Keyframes e `--lateral-giro` reaproveitados do `index.css`; o celular não muda.
- Bifurcar pela lateral da web: botão no hover do cartão (Claude/Codex abertos no PC), `ConversationList` ganhou `aoBifurcar`/`bifurcando`; usa a rota `/conversas/{id}/bifurcar` e abre a nova no centro.
- Abertas/Últimas mais finas (~34px), busca nova (lupa, atalho `/`, limpar, Esc limpa, foco luminoso), Terminais abaixo de Últimas conversas.
- Uso das contas: popover opaco (as conversas apareciam atrás), reset visível em cada janela ("reseta 01:40 · em 2h 10min") e contas do mesmo agente agrupadas com cabeçalho ("Claude · 2 contas"). Teste novo em `UsoDasContas.test.tsx`.
- Nova conversa rápida na web (`src/web/NovaConversa.tsx`): modal com projeto (ícone, busca), agente em cartões (lembra o último), conta em chips ("Automática" = padrão do PC) e nome opcional; abre pelo botão do topo, pelo "+" no hover de cada projeto, pelo rodapé ou pela tecla N. O spawn não devolve id: o modal espera a conversa nova aparecer em `/conversas` (até 20 s) e abre no centro. Substitui o painel inline da `NovaSessao` na web (o celular segue com ele).
- Fluxos premium + criação melhor (2026-10-30, v0.7.10): `src/features/fluxos/fluxos.css` leva a linguagem da lateral nova (fio de luz, reflexo, brilho de status, anel girando no nó que trabalha, vidro nos menus/diálogos/painel). "Novo fluxo" vira modal (`NovoFluxo.tsx`): nome, Global/Projeto e começar de Em branco, 4 modelos prontos com o kit (`MODELOS_DE_FLUXO`: QA em loop, testes até passar, revisão+PR, reunião do time), IA ou JSON. Boas-vindas mostram os fluxos salvos em cartões com a prévia das etapas. "+ Etapa" com uma etapa selecionada entra logo depois dela já ligada (no meio do caminho, empurrando o resto). Menus de etapa com ícone do tipo. Teste: `modelosDeFluxo.test.ts`. Saídas ligadas (sim/não/esgotou e a normal) acendem: porta cheia na cor, rótulo com ●; as soltas ficam apagadas; na execução, a saída por onde o fluxo seguiu ganha selo e brilho (`ligadas`/`temEntrada` no data do nó). Hover das portas sem crescer (o scale somava com o transform antigo e deslocava a porta) e sem levantar o nó (as linhas não acompanhavam).
- Cursor com conversas (2026-10-30, v0.7.10): `crates/omni-core/src/cursor.rs` lê o chat do agent (`~/.cursor/chats/<hash>/<chatId>/store.db`: SQLite de blobs sha256; `meta` chave `0` = JSON em hex com `latestRootBlobId`; raiz protobuf com os ids das mensagens no campo 1; mensagens JSON `{role, content}`, pedido dentro de `<user_query>`, hora no `<timestamp>`). Formato conferido no agent 2026.10.19 com um chat real. Entra no histórico (desktop: Histórico com aba Cursor e Recentes; web: lista e timeline via `FeedCache::read`), na timeline da conversa do OMNI (`resolve_transcript` acha o chat por pasta + instante, id = pasta do chat) e no retomar (`agent --resume <chatId>`, `--model`; esforço não se aplica). Chat aberto sem mensagem (`hasConversation` falso) fica de fora. Sessão ao vivo: ver a linha "Conversa ao vivo do Cursor".
- Conversa ao vivo do Cursor (2026-11-02, v0.7.10): telas reais do agent 2026.10.22 no acervo (`cursor.nada.*`, sonda `sonda_cursor`). Campo = última linha `→ …`; vazio = dica ("Plan, search, build anything"/"Add a follow-up"); turno = "ctrl+c to stop" na linha do campo (aceita fila). `ready`/`pode_enfileirar`/`in_turn`/`screen_tracked` cobrem o Cursor; processo vivo = `node.exe`; `AGENTES_COM_CONVERSA` inclui cursor. Conferido na sessão viva do dev (`reproduzir_tela`, `OMNI_TELA_CLI=cursor`). Pendente: aprovação do Cursor (com `--trust` não apareceu pedido; capturar a tela quando aparecer). Reiniciar (ou o engine voltar) relançava `agent --trust` puro: chat novo, e a Conversa seguia lendo o antigo (mensagem ia, resposta não aparecia, "carregando" infinito). Agora `comando_ao_reiniciar` acrescenta `--resume <chat do segmento>` quando o chat tem mensagem (`chat_do_cursor`).
- Conversa no `npm run dev` dava "Unexpected token '<', "<!doctype"…" (2026-10-30, v0.7.10): o hot-reload reexecutava `src/mobile/api.ts` e o transporte do engine voltava ao `fetch` (o Vite devolvia o HTML). Transporte agora fica em `globalThis.__omniTransporte`. Só afetava dev.
- Aba Arquivos (2026-11-01, v0.7.10): árvore estica até o fim da aba (`flex-1`, wrapper `min-h-full flex-col` só na aba files). Botão direito (novo arquivo/pasta, revelar, copiar caminho) e soltar arquivo (interno ou do Explorer) no espaço vazio caem na raiz do projeto.
- Menu do botão direito da árvore (2026-11-02, v0.7.10): vidro, cabeçalho com ícone/nome do item (selo "raiz"), grupos com ícone e separador, não vaza da janela, setas navegam. Atalhos novos na árvore: F2 renomeia e Delete exclui (com confirmação) o item em foco; o menu mostra os atalhos.
- Menus dos chips do composer (conta/modelo/esforço) redesenhados (2026-11-02, v0.7.10): vidro como o menu da árvore, largura pelo conteúdo (dica do modelo numa linha), check à direita, sem o ícone repetido em cada opção, um anel só no gatilho. Só CSS, bloco "Chips do composer, v2" no fim do `mobile.css`.
- Modelo do Cursor no chip da conversa (2026-11-02, v0.7.10): a lista vinha vazia (`opcoes_da_conversa` só tratava claude/codex/antigravity). Agora lê `agent models` (via `cmd /c`, cache de um dia em `modelos-cursor.txt`, `saida_em_cache` compartilhado com o Antigravity), parser `omni_core::cursor::modelos`; o modelo atual vem do `lastUsedModel` do store.db. ~270 modelos com o esforço no id, então sem chip de esforço; seletor ganha busca acima de 15 opções. Trocar = reabre com `--resume <chat> --model <id>`.
- Conversa do Codex sem histórico ("nenhum transcript foi associado por aproximação") (2026-11-04, v0.7.11): com o modo Auto o Codex abre um subagente revisor (`source: {subagent: guardian}`) com rollout próprio na mesma pasta segundos depois; eram dois candidatos e `resolve_transcript` desistia. Subagente agora é ignorado, e a janela pasta+instante subiu de 30 s para 90 s (máquina lenta levou 35 s para abrir a sessão).
- "Confiar nesta pasta?" do Codex virava "entrada não reconhecida" (2026-11-04, v0.7.11): o menu termina em "Press enter to continue", rodapé que o `escolha_numerada` não aceitava. Agora vira cartão de escolha (1 confia, 2 sai). Tela real no acervo (`codex.escolha.confiar-pasta-0.154.0.txt`); a sonda ganhou `OMNI_SONDA_CONFIANCA` para capturar essa tela.
- "Entrada do CLI não reconhecida" no navegador com o campo do Claude vazio (2026-11-04, v0.7.11): a sugestão de próximo prompt vem em cinza RGB (153,153,153), sem `dim`, e o `composer_vazio` a lia como rascunho; abrir no PC redesenhava a tela e destravava. Cinza (RGB igual nos três canais ou índices 8/232–250) agora conta como dica. Teste em `exemplo_com_palavras_apagadas_em_separado_continua_vazio`; a sonda ganhou `OMNI_SONDA_SEGUNDOS` e imprime a linha do cursor célula a célula.
- Reler sem reabrir o app (2026-11-04, v0.7.11): clicar na conta do git do rodapé relê na hora (antes só a cada 2 min, e `gh` instalado com o app aberto nunca era achado: `ampliar_path` antes do `gh` + `Program Files\GitHub CLI` nos locais conhecidos). O sino tem "Procurar versão nova" e também relê sozinho a cada hora (antes só ao abrir).
- Codex do npm travava em "entrada não reconhecida"/"Sem sessão ativa" (2026-11-04, sem release): no Git Bash o `codex` do npm é um script `sh`, e o bash intermediário fecha depois do exec (`codex.exe ← node.exe ← sh.exe ← ?`), então `provider_running` não chegava ao pid da PTY e dava o agente como parado. Fallback: mesmo processo hospedeiro do console (`NtQueryInformationProcess` classe 49, o `conhost`/`OpenConsole` da ConPTY) que o shell da PTY. Teste `agente_atras_de_script_sh_no_git_bash_conta_como_rodando` (falha sem o fallback). O Codex nativo (instalador) não passava pelo script, por isso aqui funcionava.
- Codex sem rollout ainda (parado no "confiar nesta pasta?") mostrava "histórico indisponível" (2026-11-04, sem release): sem nenhum candidato na pasta/instante agora é conversa vazia (`codex_sem_rollout`); só ambíguo continua indisponível.
- Conversas abertas sumiam da web: "Abertas no PC" só mostrava o projeto escolhido (vazia com conversas rodando em outro projeto, e o "Trabalhando agora" saiu na v0.7.8). Agora lista as sessões abertas de todos os projetos, com o projeto no cartão e as do projeto escolhido primeiro (teste em `WebApp.test.tsx`).

### Lateral premium: linhas de projetos, chats, terminais e recentes (2026-10-29, v0.7.9)

- Bloco "Lateral premium" no fim do `index.css`: superfície com fio de luz no topo, reflexo atravessando a linha no hover, avatar em vidro, anel girando em volta do agente trabalhando (`@property --lateral-giro`), luz correndo na barra de quem trabalha, brilho pulsando em quem pede aprovação, entrada suave e ações do hover em vidro (`.lateral-acoes`).
- `Sidebar.tsx`: linha do chat ganhou `data-status` (status da conversa; terminal rodando = trabalhando). Respeita reduzir movimento e animações desligadas.
- Compacta: linhas da lateral ~50px → ~38px (avatar 26px, respiro e entrelinha menores), só dentro do `aside` (Histórico mantém o tamanho).

### Troca de conta no limite: tela nova do Claude 2.1.312 (2026-10-29, v0.7.9)

- Causa: o Claude passou a mostrar o limite no rodapé (`⚠ Usage limit reached · limit resets…` + `Continuing automatically at… · Esc to cancel`). O "Esc to cancel" fazia `cancelavel()` achar menu aberto → campo "não reconhecido" e troca manual bloqueada; o aviso não virava `usage_limit` (⚠ fora dos marcadores + contagem do turno), então a troca automática nunca disparava.
- Correção: `limite_no_rodape` (main.rs) lê o estado atual embaixo do campo e marca `usage_limit` independente da contagem; `cancelavel` ignora a linha "continuing automatically"; ⚠ entrou em `MARCADORES`. Na interface, `podeReabrir` libera trocar conta/modelo com o agente parado ou no limite (só bloqueia trabalhando).
- Rede: tela real `tests-fixtures/telas/claude.nada.limite-continua-sozinho-2.1.312.txt` (o `telas_do_acervo` cobra campo livre + limite em toda tela `.limite-`) e teste `rodape_do_limite_vale_mesmo_com_o_aviso_ja_na_tela`.
- Publicada na v0.7.9.

### Web/celular: projetos certos, ícones do PC, layouts, arrastar e Ajustes com avisos (2026-10-29, v0.7.9)

- **Engine**: `raiz_do_projeto`/`dono_da_pasta` (mobile.rs) — mesma regra de `pastaDoProjeto`: subpasta descartável
  (`.worker-data/videos/<uuid>`) conta como do projeto pai, na lista de projetos e no `project_id` das conversas do
  histórico. Teste `subpasta_descartavel_conta_como_do_projeto_pai`.
- **Ícone do projeto na web**: o desktop publica o ícone efetivo (`useWorkspace` → `PublishedProject.icone`, escolhido
  ou o favicon achado). O caminho **não** sai no HTTP: o catálogo só diz `icone: true`, e `GET /projetos/{id}/icone`
  devolve `{tipo, dados}` via `omni_core::feed::icone_do_projeto` (canônico dentro da pasta do projeto, imagem, ≤256 KB;
  teste no feed.rs). Web/celular: `src/mobile/IconeDoProjeto.tsx` (lista de projetos, cartões, filtro do histórico).
- Web: filtro do histórico virou `Select` com ícone e "N conversas" (só projetos com conversa). `Select` ganhou `aria-label`.
- Web: **Layouts** no topo (o mesmo `LayoutPresetPicker` do PC, agora com `onEscolher`/`atual`/`onAutomatico`); o centro
  monta as células pelo molde (`celulas`), até 6 conversas. **Arrastar**: cartão da lateral → célula; topo do painel →
  outra célula troca de lugar (`colocarNaCelula`). Layout guardado no navegador (`omni-web-layout`). Botão de avisos no topo.
- Celular: **barra de baixo** (Início · Precisa de você com contador · Ajustes) e tela **Ajustes** (`#/ajustes`,
  `AjustesDoAparelho.tsx`): notificações (pedir permissão, aprovação, terminou, vibrar, com a página na tela, teste),
  conexão (PC, versão, versão de computador) e "Desconectar este aparelho" com confirmação. Uso/Prévia foram para o fim do início.
- Avisos: `src/mobile/notificacoes.ts` + `src/mobile/sw.js` (emitido no build, público em `/sw.js`; só mostra aviso e
  foca a página no toque). Só em HTTPS (modo "Seguro com HTTPS"); com a página fechada de vez não chega — Web Push
  (VAPID) seria o próximo passo. Histórico do PC: botões no padrão das Configurações (`:is(.settings-conteudo, .historico)`).
- Testes: `celularAjustes.test.tsx`, `WebApp.test.tsx` (Select), `useWorkspace.test.tsx` (publicação agora assíncrona).
- Depois: **Configurações na web** (engrenagem no topo, `#/ajustes`): a mesma `AjustesDoAparelho` (prop `pagina`, `children`)
  + grupo "Tela" com o layout das conversas. Celular: engrenagem também no topo do início. Lateral do PC: **busca nos
  Recentes** (input ali mesmo, procura no histórico inteiro, até 10 resultados).

### Seletor de ícone abria sozinho (2026-10-28, v0.7.9)

- Trocar de aba na lateral e voltar remontava `AvatarDoProjeto`/`AvatarDoWorkspace` com o `pedido` antigo (contador guardado
  no Sidebar) e o efeito reabria o seletor. `useAbrirAoPedir` ignora o valor da montagem; teste em `iconesDoProjeto.test.tsx`.

### Conversa do Codex vazia com o terminal cheio (2026-11-26, sem release)

- [x] Retomada pelo Recentes (notebook): o terminal mostrava a conversa e a aba Conversa ficava vazia. O índice
  guarda `x.jsonl`; o Codex compacta rollout velho para `x.jsonl.zst`. `resolve_transcript` já aceitava o `.zst`,
  mas `itens_cached`/`fontes` (e a limpeza em `armazenamento.rs`) checavam `Path::exists()` no `.jsonl` antes e
  pulavam o trecho como "ainda sem arquivo". Agora `omni_core::transcript_existe` aceita os dois. Teste
  `codex_com_rollout_compactado_ainda_mostra_a_conversa` (falha sem a correção). Neste PC, 6 conversas Codex
  do índice estavam nesse estado.
- [ ] Confirmar no notebook depois da release (não deu para ver os arquivos de lá).

### Login de 1 ano do Claude: fim do "Login reached its time limit · Please run /login" (2026-11-26, sem release)

- [x] Configurações → Contas: botão de relógio em cada conta Claude ("Login de 1 ano") abre `claude setup-token`
  numa aba do projeto ativo com a conta. O engine lê a tela (`guardar_token_do_setup`, `main.rs`), acha o token
  (`omni_core::token_na_tela`, aguenta a linha quebrada pela TUI) e grava `<pasta da conta>/.omni-token-longo`.
  `omni_core::env_for` passa `CLAUDE_CODE_OAUTH_TOKEN` a todo Claude daquela conta (terminal, celular, fluxos,
  voz, IA dos Estudos). A conta mostra "login de 1 ano"; `contas_com_login_longo` só devolve ids.
- [x] Escrita do `.claude.json` (`garantir_verdadeiro`) virou atômica (temporário + rename).
- [ ] Ver na prática: o texto exato da tela do `setup-token` (2.1.332) não foi capturado; o teste usa um modelo.
  Sessões já abertas antes do token continuam com o login antigo até reabrir.


### Pergunta do Claude em citação ("▎" em cada linha) (2026-11-26, sem release)

- [x] Pergunta longa do AskUserQuestion (2.1.332) vem como citação: cada linha quebrada começa com `▎`. O cartão
  mostrava a barra e partia o texto entre título e detalhe. `interaction::escolha` junta as linhas com barra num
  parágrafo só, sem a barra (teste em `pergunta_do_agente_vira_escolha`). O título pelo transcript
  (`corrigir_pela_pergunta`) continua valendo por cima quando as opções batem.
- [ ] Capturar essa tela real no acervo (`tests-fixtures/telas/`).

### Cor de destaque livre + seletor de cor próprio (2026-11-26, sem release)

- [x] Aparência → Cor de destaque: além das 9 paletas, a amostra "Outra cor" (degradê) abre o `SeletorDeCor`
  (`src/components/ui/SeletorDeCor.tsx`): quadrado saturação×brilho, barra de matiz, hex digitável (só hex),
  atalhos, popover animado, setas no teclado. `settings.accent` aceita `#RRGGBB`; `getPaleta` deriva sombra e
  versão do tema claro (`ehCorLivre`). Vale para logo, fundos animados e o celular (o tema publicado leva o hex).
- [x] `ColorPicker` também abre o seletor próprio no lugar do diálogo do sistema.

### Visualizador de HTML (2026-11-26, sem release)

- [x] Arquivo `.html`/`.htm` abre em `HtmlPane` (`src/features/files/HtmlPane.tsx`): Código | Página | Lado a lado
  (padrão). A página é um iframe pelo protocolo de arquivos do Tauri (CSS/JS/imagens relativos carregam da pasta),
  `sandbox` sem `allow-same-origin` (script da página não alcança app/IPC), recarrega quando o arquivo muda.
- [ ] Ver na prática se página com `fetch` para arquivo relativo funciona (origem opaca do sandbox pode barrar).

### Markdown estilo PDF: páginas A4 e Baixar PDF (2026-11-26, sem release)

- [x] Modo documento do `MarkdownPane` agora é `DocumentoPaginado`: os blocos renderizados são medidos numa folha
  escondida e repartidos em folhas A4 (794×1123 px, margem 72), numeradas. Bloco maior que uma folha fica sozinho.
- [x] "Baixar PDF": diálogo de salvar → copia as folhas para `#md-impressao` no body, liga `html.imprimindo-md`
  (CSS de impressão só mostra as folhas, `@page` A4 sem margem) e o comando `salvar_pdf_da_pagina`
  (`src-tauri/src/pdf.rs`) usa o `PrintToPdf` do WebView2 (texto selecionável). Fora do Windows: `window.print()`.
- [ ] Testar o PDF gerado de verdade (só compilou; quebra de página e fundo branco precisam ser vistos).

### Release v0.7.18 (2026-11-26)

- [x] Publicada e liberada como latest (Windows, Mac e Linux): Estudos (Roadmaps, Mentor, Pomodoro, Análises),
  login de 1 ano do Claude, cor de destaque livre, visualizador de HTML, Markdown em páginas A4 + Baixar PDF e
  as correções de Codex compactado e perguntas do Claude. Rust 1.99.1 fixo no release.yml resolveu o build Mac/Linux.

### Estilo do app: Pixel | Suave (2026-11-29, sem release)

- [x] Aparência → Tema → "Estilo do app" (`settings.estilo`, `data-estilo` no `<html>`, aplicado em `main.tsx`
  antes do 1º quadro). Trocar grava e recarrega a janela.
- [x] `postcss-estilo.js` (ligado no `vite.config.ts`, depois do Tailwind): sombra dura → `var(--sombra-suave-*,
  original)`, borda 2-3px → `var(--borda-suave, original)`, `steps()` → `var(--passos-suave, original)`, e regra
  com caixa pixel sem raio ganha `border-radius` só em `:root[data-estilo="suave"]`. No pixel nada muda (fallback).
  Variáveis e ajustes globais em `src/estiloSuave.css`. Teste: `src/test/estiloSuave.test.ts`.
- [ ] Ícones arredondados no suave (lucide-static como devDependency + gerador, igual ao `gen-pixel-icons.mjs`):
  instalação bloqueada pela permissão, aguardando a pessoa liberar.
- [ ] Ver na tela (precisa reiniciar o `npm run dev`: mudou o `vite.config.ts`) e ajustar o que destoar.
- [x] Web/celular seguem o PC: `estilo` no `PublishedTheme` (protocolo + `App.tsx`), `mobile/tema.ts` aplica e
  recarrega se mudou, `web/main.tsx`/`mobile/main.tsx` aplicam o guardado antes do 1º quadro e carregam as
  fontes. `vite.mobile.config.ts` também passa pelo `postcss-estilo.js`. Prints conferidos na fixture
  (`OMNI_FIXTURE_ESTILO=suave cargo test -p omni-engine browser_fixture -- --ignored`).
- [ ] Web/celular no app instalado: o engine embute `dist-mobile` na compilação, então só chega numa release.
- [ ] Estilos inline com sombra dura (ex.: `IconeDoRoadmap` em `roadmaps/comuns.tsx`) não passam pelo plugin.
- [x] Suave com a fonte do AdPilot: Inter (texto) e Sora (títulos/`.pixel-text`, sem caixa-alta), embutidas via
  `@fontsource-variable/*`. Ícones: `gen-pixel-icons.mjs` agora inlinea também o equivalente do `lucide-static`
  (mapa `LUCIDE`); `makeIcon` desenha o Lucide quando `data-estilo="suave"`. Marcas sem equivalente seguem pixel.
  Amostras da cor de destaque viram bolinhas. Print conferido (Configurações → Aparência).
- [x] Acabamento do Suave (2026-11-30): plugin também arredonda `border-radius: 0` declarado, caixas de borda
  fina de 1px (`--raio-suave-sm`) e quadradinhos pintados de até 8px (viram bolinha). `estiloSuave.css`:
  ação principal/opção escolhida em degradê com brilho e halo, botão neutro com linha fina, campo com anel de
  foco, item ativo do menu com faixa em degradê, fio de luz no topo das superfícies. Escala de cantos 10/12/18.
- [x] Texto dos botões maior no Suave (13,5px no `sm`, 15px no `md`/`lg`): o padding do `Button` era medido
  para a fonte pixel e sobrava vazio com Inter. Só a fonte muda, para não inflar botões de ícone com `p-*`.
- [x] Conversa no Suave (só `estiloSuave.css`): seu balão em degradê com canto achatado, avatar redondo com halo,
  texto 15px, código em cartão arredondado (13px), tabela em cartão com cabeçalho, citação com barrinha, ações em
  cartão leve, anexos/imagens/aprovação arredondados. Print conferido no web do PC (fixture).

### Release v0.7.19 (2026-11-30)

- [x] Publicada e liberada como latest (Windows, Mac e Linux): estilo Suave (Pixel | Suave), web/celular seguindo
  o PC, conversa e botões refinados no Suave. CI (`ci.yml`) também fixado no Rust 1.99.1: o stable quebrava o
  `tauri-build` no macOS (PermissionDenied), mesma causa já resolvida no release.yml.

### Lateral: arrastar projetos e recolher (2026-11-30, sem release)

- [x] Arrastar projetos: a cópia que segue o ponteiro herdava a animação de entrada do `.lateral-item` (`transform` com
  fill `both`) e ficava presa no canto; a linha de inserção usava o `::after` do reflexo (transladado e cortado pelo
  overflow). Regras próprias no `index.css` (+ `estiloSuave.css` não corta o item com `data-soltar`).
- [x] Recolher a lateral: botão de seta na fileira de abas e atalho configurável `toggleSidebar` (Ctrl+B). Recolhida,
  vira faixa de 44px com os ícones das abas (clicar abre na aba). Salvo em `omni-lateral-recolhida`. Com foco no
  terminal o atalho não dispara (Ctrl+B é da CLI). Teste em `Sidebar.test.tsx`.
- [x] Faixa recolhida refeita (classes `.lateral-trilho*`): reusar `.lateral-aba` (`flex: 1`) esticava os botões na
  altura toda. Agora 48px, botões quadrados de 36px agrupados no topo, divisor sob a seta e ativo com fundo de destaque
  + barrinha à esquerda (dentro do botão, senão a borda pixel corta).
- [x] Suave: avatar do GitHub no rodapé redondo por inteiro (moldura, foto e ponto de status); antes só a moldura
  arredondava e a foto vazava nas quinas.
- [x] Animação de abrir/recolher a lateral (GSAP, 260ms `power3.inOut`): anima a largura entre 48px e a largura salva;
  durante a animação `.lateral-animando` corta o conteúdo com a largura final (sem quebrar linha) e ele surge com fade.
  Faixa alinhada à esquerda para os ícones ficarem parados. Sem animação com movimento desligado/reduzido.
- [x] Suave, restos do pixel (`estiloSuave.css`): abas dos painéis em pílula (ativa tingida da cor, × redondo),
  "+"/dividir em botões de 28px arredondados; Novo agente com selo redondo com check, chão da cena em linha de luz
  (sem listras) e sombra em elipse; chaves liga/desliga (`ext-chave`, `kb-chave`) em pílula com bolinha redonda e
  trilho ligado em degradê. Contraste: texto apagado ~2,4:1 → ~4,7:1, secundário ~8:1, bordas um pouco mais
  visíveis (escuro e claro separados). Tooltip nativo (`title`) segue quadrado: é do sistema.
- [x] Plugin `postcss-estilo.js`: regra só de estado (`:hover/:focus/:active`) não ganha raio próprio. O hover dos cards
  do Novo agente tinha sombra dura maior (`0 6px 0` → lg) e trocava o canto 12px → 18px ao passar o mouse. Teste em
  `estiloSuave.test.ts`. Vale para o app todo (outros hovers com sombra maior tinham o mesmo efeito).
- [x] Suave: Select refeito — aberto com anel fino (sem halo grosso), lista em cartão sólido com sombra, opções em
  pílula (hover neutro, escolhida tingida da cor, sem a barrinha quadrada), texto 13/11px.
- [x] Suave: Select refeito de novo (pedido "continua feio"): gatilho em vidro claro 40px, aberto só acende a linha
  (sem anel/halo do foco), seta na cor; lista em cartão com fio de luz e sombra funda; check à direita (antes ocupava
  coluna vazia à esquerda), opção marcada tingida leve, hover neutro, nome 13,5px semibold.
- [x] Conversa | Terminal: a conversa era desmontada ao ir pro terminal e remontada ao voltar (recarregava, piscava
  "Abrindo a conversa…", perdia a rolagem). Agora fica montada após a 1ª vez, só `invisible` (a guarda do colar em
  `MobileApp` já ignora `.invisible`), e a troca é fade cruzado (`.aba-camada` em `web.css`; o terminal só some depois
  da conversa aparecer). No Suave o par vira controle segmentado com a pílula da cor deslizando (`@starting-style` na
  cópia recém-montada; testado no Edge: 0→100% em ~280ms com mola leve).
- [x] Suave: campo de mensagem refeito (`estiloSuave.css`, vale desktop/web/celular). Sem cantoneiras pixel nem a linha
  de luz que vazava; cartão de vidro 22px (reforço `form.composer.composer`: o plugin dava 12px mais específico), anel
  em gradiente cônico girando no foco (`@property --cz-ang` + máscara) que fica verde e mais rápido com o agente
  trabalhando, halo embaixo. Chips em pílula de 30px (o Select novo de 40px tinha inchado os chips), Plano|Auto em
  pílula, anexar/mic/renomear/exportar redondos, Enviar circular em degradê. Anel parado com movimento desligado.
- [x] Suave, lateral: fileira de seções do topo em trilho de pílula, com o marcador (que o GSAP já deslizava) virando
  a pílula da ativa; títulos de seção sem o fio laranja; rodapé (Fluxos…Configurações) num cartão, itens em pílula com
  ícone num quadradinho próprio (hover tinge, ativo em degradê da cor com ícone preenchido). Ganchos novos no
  `Sidebar.tsx`: `lateral-rodape`, `lateral-nav`, `lateral-nav-icone`.
- [x] Suave, campo de mensagem (2ª demão): conta|modelo|esforço numa cápsula segmentada (seletores por irmão, sem TSX),
  divisória em degradê, aurora lenta no fundo durante o foco, cursor e seleção na cor, barra de contexto em degradê
  com brilho (esquenta em médio/alto), Enviar com pulso quando dá para enviar e ícone que inclina no hover; reforço
  `button.composer-enviar.composer-enviar` (o plugin deixava o Enviar quadrado). Movimento desligado para tudo.
- [x] Suave, campo de mensagem em 3 faixas (só CSS: `.composer-rodape { display: contents }` + `order`): ajustes no topo
  (contexto, cápsula conta|modelo|esforço, renomear/exportar à direita) com divisória, texto no meio, e embaixo
  anexar/microfone à esquerda e Plano|Auto + Parar + Enviar à direita. Antes a barra única quebrava em 2 linhas com o
  grupo da direita solto. Em 660px cabe numa linha, inclusive com o Parar.
- [x] Plano/Auto pedia dois cliques: a rota `modo` só enfileira (202) e a página relia uma vez antes de o terminal
  trocar, apagando o "pedido" → botão voltava ao modo antigo. `trocarModo` agora relê até a tela confirmar (~6 s).
  Suave: Plano|Auto virou controle de dois botões (ativo em degradê, hover, clique afunda). Exportar para outro
  agente ganhou `RobotIcon` (usava o mesmo ícone do Enviar).
- [x] Parar logo depois de enviar deixava o prompt preso no campo da CLI ("não reconhecida" até apagar à mão).
  Causa, vista na CLI real com a `sonda_parar` (Claude 2.1.337): depois do Esc o campo volta desenhado emendado na
  borda de cima pela quebra automática; o `contents()` do vt100 junta as duas linhas ("────❯ responda"), o `❯` sai do
  começo da linha e o `sobra_no_campo` não via o texto (só "funcionava" quando havia outro `❯` antigo na tela). Agora
  lê linha a linha (`linha_a_linha`). O laço do parar virou `interaction::laco_de_parar`, o mesmo que a sonda roda:
  `OMNI_SONDA_CWD=<pasta confiável> OMNI_SONDA_ATRASOS="0|150|400|900" OMNI_SONDA_SAIDA=<arq> cargo test -p
  omni-engine sonda_parar -- --ignored --nocapture` (gasta uns prompts curtos). Antes: 3 de 5 atrasos ficavam presos;
  depois: 5 de 5 limpos. Hooks lentos de UserPromptSubmit alargam a janela em que o Esc devolve o texto.
- [x] Suave: barras de rolagem em pílula fina neutra, sem as setinhas do Windows (com `scrollbar-width/color` o
  WebView2 novo desenha a barra nativa e ignora `::-webkit-*`; no Suave as duas viram `auto !important`). Sua
  mensagem virou balão preenchido em degradê da cor com texto branco. Glifos de janela/painel (`PixelGlyph.tsx`:
  minimizar, maximizar, restaurar, fechar, +, dividir, grade, expandir/recolher) viram traço vetorial arredondado no
  Suave (lê `data-estilo` na renderização; trocar de estilo recarrega a janela).
- [x] Suave: chip de contexto do campo de mensagem virou medidor em anel (SVG `pathLength=100`) + porcentagem + "66k /
  400k"; cor da conta → amarelo (≥60%) → vermelho (≥85%, chip tingido). Elemento novo `.m-contexto-medidor` em
  `AjustesDaConversa.tsx`, escondido no pixel (`mobile.css`), que segue com texto + barra.
- [x] Suave: item escolhido com um desenho só — menu das Configurações e fileira de abas do topo da lateral seguem o
  rodapé da lateral (`.lateral-nav`): degradê leve + fio da cor, ícone num quadradinho que fica preenchido em degradê
  com ícone branco; sem barrinha lateral nem brilho em volta. Na fileira do topo, o marcador que desliza virou o
  quadradinho preenchido.
- [x] Campo de mensagem sumia ao abrir o anexo (clipe) no Suave: o `:focus-within` trocava a `animation` do cartão
  (aurora no lugar da entrada `cz-entra`); sem foco a entrada (opacidade 0, `backwards`) recomeçava, e com o diálogo do
  Windows aberto `:root[data-foco="fora"] *` pausa todas as animações → congelava invisível. Agora a lista de animações
  é fixa (`cz-entra, cz-aurora paused`) e o foco só muda o `play-state`. Armadilha: nunca trocar `animation` de
  elemento com entrada `backwards` por estado (foco/hover) — com a janela fora de foco ela congela no 1º quadro.
- [x] Release só para Windows, compilada no PC (Mac/Linux pausados; voltam reativando a tag no `release.yml`, hoje só
  `workflow_dispatch`). `release.mjs publicar` agora: build do engine em release + `tauri build --bundles nsis`,
  confere que a assinatura usa a mesma chave do `updater.pubkey`, monta `installers/v<versão>/` (nome com ponto, como
  o GitHub sobe) com `latest.json` (`windows-x86_64` e `-nsis`), e só então commit/push/tag + `gh release create
  --draft`. `aguardar` só confere o rascunho. Antes: ~27 min no GitHub, com o cache preso à tag (nunca reaproveitado)
  e o engine com `-j 1`. Engine em release agora usa todos os núcleos; com o app de dev aberto o sidecar em uso é
  renomeado (`*.antigo`) em vez de derrubar o engine de dev. Quem instalou pelo MSI cai no `windows-x86_64` (NSIS).
- [x] **v0.7.20 publicada** (2026-12-02), a primeira compilada no PC e só Windows: `publicar` levou ~9 min
  (build + commit/tag/rascunho), contra ~27 min no GitHub. latest.json público responde 0.7.20.

### Login expirado na conversa + notas da memória visíveis (2026-12-28, sem release)

- [x] Tela "Your login expired · Select login method:" do Claude (2.1.33x) não tem rodapé "Enter to confirm · Esc
  to cancel", e a conversa travava em "Entrada do CLI não reconhecida". `escolha_numerada` aceita "Select login
  method:" como fim da caixa (como a revisão das perguntas). Título fixo "Login" (a tela pode vir sem borda em cima),
  rótulo/explicação separados no " · ", e a resposta anda com setas + Enter a partir do `❯` (o número sozinho não é
  garantido nesse menu). `CartaoDePergunta` traduz e lembra do Login de 1 ano (Configurações → Contas → relógio, que já
  existia). Teste `login_expirado_vira_escolha` (texto colado pelo usuário).
- [ ] Ver na prática: o texto exato da tela de login não foi capturado num PTY real (só o texto colado). Depois da
  opção 1 o Claude abre o navegador no PC; se a tela seguinte ("Paste code here…") também travar, capturar.
- [x] Conhecimento → "Ver notas": notas da memória (`omni-rag` `todas_as_notas`, comando `rag_notas`) em lista (busca,
  filtro de projeto, 150 por vez) e grafo estilo Obsidian. Grafo: nós = notas + tags usadas por 2+ notas + projetos
  (pontes, em vez de nota↔nota por tag, que explodiria), mais `[[slug]]`. Canvas único, linhas num traço só, pontos
  num `fill` por cor, rótulos só no zoom/foco; força com repulsão só na grade de vizinhos e laço que para ao assentar
  (zero CPU depois). 2000 notas assentam em ~0,6 s de cálculo (teste em `grafoDeNotas.test.ts`). Clique abre o painel
  com o texto (Markdown), tags (filtram) e as notas ligadas.

### Tarefa pelo MCP + Conhecimento redesenhado (2026-12-29, sem release)

- [x] MCP `criar_tarefa` (omni-rag, `mcp.rs`): "crie uma tarefa disso" → acrescenta na lista do engine (`/tarefas`), que aparece na barra superior, web e celular. Teste `criar_tarefa_acrescenta_no_fim_sem_mexer_nas_outras`. Sem trava: edição na tela no mesmo instante pode sobrescrever (ponytail no código).
- [x] Filtro de projeto das notas aceita digitar (`Select searchable`).
- [x] Conhecimento refeito no esqueleto do Histórico (topo glass, linha de filtros, painel glass em tela cheia): abas Memória | Arquivos no topo, abre direto no grafo de notas; "Claude usa o OMNI" e "Memória compartilhada" viraram interruptores compactos; arrastar arquivo cobre o painel com "Pode soltar".
- [ ] Ver na prática: pedir "crie uma tarefa…" numa conversa com "Claude usa o OMNI" ligado (sessão reaberta).

