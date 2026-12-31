import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { dentroDoApp } from "../../lib/dentroDoApp";
import { BookIcon, CircuitIcon, CloseIcon, FileTextIcon, FolderPlusIcon, TrashIcon } from "../../components/ui/PixelIcon";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { iconForPath, iconStyle } from "../files/fileIcons";
import {
  adicionarArquivos,
  buscarConhecimento,
  enviarArquivo,
  claudeUsaABase,
  estadoDaMemoria,
  ligarBaseNoClaude,
  ligarMemoria,
  listarFontes,
  removerFonte,
  tamanhoLegivel,
  type EstadoDaMemoria,
  type FonteDeConhecimento,
  type ResultadoDeBusca,
} from "./conhecimentoService";
import { NotasDaMemoria } from "./NotasDaMemoria";
import "./conhecimento.css";

const INTERVALO_DA_IMPORTACAO_MS = 1500;
const ATRASO_DA_BUSCA_MS = 200;
const TIPOS = [".pdf", ".docx", ".xlsx", ".pptx", ".md", ".txt", ".csv", ".json", ".html", ".sql", ".db", ".backup", ".zip", ".gz", "código"];

/** Conhecimento: a memória (grafo de notas) e a base de arquivos, no mesmo layout do Histórico. */
export function ConhecimentoView({ onClose }: { onClose: () => void }) {
  const [fontes, setFontes] = useState<FonteDeConhecimento[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [claude, setClaude] = useState<boolean | null>(null);
  const [mudandoClaude, setMudandoClaude] = useState(false);
  const [memoria, setMemoria] = useState<EstadoDaMemoria | null>(null);
  const [consulta, setConsulta] = useState("");
  const [resultados, setResultados] = useState<ResultadoDeBusca[]>([]);
  const [aba, setAba] = useState<"memoria" | "arquivos" | null>(null);

  const recarregar = useCallback(() => listarFontes().then(setFontes).catch((motivo) => setErro(String(motivo))), []);
  const importar = useCallback(async (caminhos: string[]) => {
    if (caminhos.length === 0) return;
    setErro(null);
    await adicionarArquivos(caminhos).catch((motivo) => setErro(String(motivo)));
    await recarregar();
  }, [recarregar]);

  useEffect(() => {
    void recarregar();
    claudeUsaABase().then(setClaude).catch(() => setClaude(false));
    estadoDaMemoria().then(setMemoria).catch(() => setMemoria(null));
  }, [recarregar]);

  // A importação roda em segundo plano, um arquivo por vez: a lista é a fonte do progresso.
  useEffect(() => {
    const relogio = setInterval(() => void recarregar(), INTERVALO_DA_IMPORTACAO_MS);
    return () => clearInterval(relogio);
  }, [recarregar]);

  useEffect(() => {
    let parar: (() => void) | undefined;
    let vivo = true;
    void import("@tauri-apps/api/webviewWindow").then(async ({ getCurrentWebviewWindow }) => {
      const cancelar = await getCurrentWebviewWindow().onDragDropEvent((evento) => {
        const dados = evento.payload;
        if (dados.type === "enter" || dados.type === "over") setArrastando(true);
        else setArrastando(false);
        if (dados.type === "drop") void importar(dados.paths);
      });
      if (vivo) parar = cancelar; else cancelar();
    }).catch(() => undefined);
    return () => { vivo = false; parar?.(); };
  }, [importar]);

  useEffect(() => {
    if (!consulta.trim()) { setResultados([]); return; }
    const espera = setTimeout(() => {
      buscarConhecimento(consulta).then(setResultados).catch((motivo) => setErro(String(motivo)));
    }, ATRASO_DA_BUSCA_MS);
    return () => clearTimeout(espera);
  }, [consulta]);

  // Web e celular: o arquivo sobe para o PC (não há caminho local para mandar).
  const seletor = useRef<HTMLInputElement>(null);
  const enviar = useCallback(async (arquivos: File[]) => {
    if (arquivos.length === 0) return;
    setErro(null);
    for (const arquivo of arquivos) await enviarArquivo(arquivo).catch((motivo) => setErro(`${arquivo.name}: ${motivo instanceof Error ? motivo.message : motivo}`));
    await recarregar();
  }, [recarregar]);
  const soltarNaWeb = dentroDoApp() ? {} : {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setArrastando(true); },
    onDragLeave: (e: DragEvent) => { if (e.currentTarget === e.target) setArrastando(false); },
    onDrop: (e: DragEvent) => { e.preventDefault(); setArrastando(false); void enviar([...e.dataTransfer.files]); },
  };

  async function escolher() {
    if (!dentroDoApp()) { seletor.current?.click(); return; }
    const escolhidos = await open({ multiple: true, title: "Arquivos para a base de conhecimento" });
    await importar(Array.isArray(escolhidos) ? escolhidos : escolhidos ? [escolhidos] : []);
  }

  async function alternarClaude() {
    setMudandoClaude(true); setErro(null);
    try { await ligarBaseNoClaude(!claude); setClaude(!claude); }
    catch (motivo) { setErro(String(motivo)); }
    finally { setMudandoClaude(false); }
  }

  async function alternarMemoria() {
    if (!memoria) return;
    setErro(null);
    try { await ligarMemoria(!memoria.ligada); setMemoria({ ...memoria, ligada: !memoria.ligada }); }
    catch (motivo) { setErro(String(motivo)); }
  }

  const totalDeTrechos = fontes?.reduce((soma, fonte) => soma + fonte.trechos, 0) ?? 0;
  const numero = (n: number) => n.toLocaleString("pt-BR");
  // Sem notas, abre nos arquivos; com notas, o grafo é a vitrine.
  const abaAtual = arrastando ? "arquivos" : aba ?? (memoria && memoria.notas === 0 ? "arquivos" : "memoria");

  return (
    <div className="historico kb" aria-label="Base de conhecimento" {...soltarNaWeb}>
      {!dentroDoApp() && <input ref={seletor} type="file" multiple hidden aria-hidden onChange={(e) => { void enviar([...(e.target.files ?? [])]); e.target.value = ""; }} />}
      <header className="historico-topo glass">
        <span className="historico-topo-icone" aria-hidden><BookIcon className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <h1 className="pixel-text text-text-primary text-sm">Conhecimento</h1>
          <p className="text-text-secondary text-[11px]">Fica só neste computador. O Claude só consulta quando você pedir: “olha na base como fizemos o deploy”.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl grow={false} value={abaAtual} onChange={setAba} options={[
            { value: "memoria", label: `Memória · ${memoria ? numero(memoria.notas) : "–"} notas`, icon: <CircuitIcon className="h-3.5 w-3.5" aria-hidden /> },
            { value: "arquivos", label: `Arquivos · ${fontes ? numero(fontes.length) : "–"}`, icon: <FileTextIcon className="h-3.5 w-3.5" aria-hidden /> },
          ]} />
          <Chave rotulo="Claude usa o OMNI" aria="Deixar o Claude usar o OMNI quando eu pedir: esta base, o histórico, a memória e os fluxos"
            ligado={claude === true} desabilitado={claude === null || mudandoClaude} onAlternar={() => void alternarClaude()}
            dica={claude ? "Vale para conversas abertas daqui em diante; as abertas precisam ser reiniciadas. Aprovar etapas de fluxo continua só na tela."
              : "Ligado, o Claude consulta esta base, o histórico, a memória e os fluxos quando você pedir."} />
          <Button size="sm" variant="ghost" onClick={onClose} aria-label="Fechar conhecimento">
            <CloseIcon className="h-3.5 w-3.5" aria-hidden />Fechar
          </Button>
        </div>
      </header>

      {erro && <p role="alert" className="kb-erro">{erro}</p>}

      {abaAtual === "memoria" ? (
        <NotasDaMemoria extra={
          <Chave rotulo="Memória compartilhada" aria="Memória compartilhada" ligado={memoria?.ligada === true} desabilitado={!memoria}
            onAlternar={() => void alternarMemoria()}
            dica="Cada conversa nova recebe as notas ligadas ao pedido; ao fim do turno, um modelo rápido guarda o que vale lembrar. Consome um pouco da sua conta." />
        } />
      ) : (
        <>
          <div className="historico-filtros glass">
            <Input size="sm" type="search" value={consulta} onChange={(evento) => setConsulta(evento.target.value)}
              placeholder="Testar uma busca na base…" aria-label="Buscar na base" className="min-w-0 flex-[2_1_14rem]" />
            <Button size="sm" variant="primary" onClick={() => void escolher()}>
              <FolderPlusIcon className="h-3.5 w-3.5" aria-hidden />Adicionar arquivos
            </Button>
          </div>

          <section className={`kb-painel glass${arrastando ? " is-arrastando" : ""}`} aria-label="Arquivos da base">
            <p className="historico-contagem">
              {consulta.trim() ? `${resultados.length} trechos achados` : fontes === null ? "Carregando…" : `${numero(fontes.length)} arquivos · ${numero(totalDeTrechos)} trechos`}
            </p>
            <div className="kb-painel-rolagem">
              {consulta.trim() ? (
                resultados.length === 0 ? <p className="kb-dica">Nada encontrado.</p> : (
                  <ul className="kb-resultados" aria-label="Resultados">
                    {resultados.map((item) => (
                      <li key={item.id}>
                        <p className="kb-resultado-fonte">{item.fonte}{item.titulo !== item.fonte && ` · ${item.titulo}`}</p>
                        <p className="kb-resultado-texto">{item.resumo}</p>
                      </li>
                    ))}
                  </ul>
                )
              ) : fontes?.length === 0 ? (
                <Soltar onEscolher={() => void escolher()} />
              ) : (
                <ul className="kb-arquivos" aria-label="Arquivos">
                  {fontes?.map((fonte) => {
                    const Icone = iconForPath(fonte.nome);
                    return (
                      <li key={fonte.id} className={`kb-arquivo is-${fonte.estado}`}>
                        <span className="kb-arquivo-icone" aria-hidden><Icone className="h-5 w-5" style={iconStyle(fonte.nome)} /></span>
                        <div className="kb-arquivo-info">
                          <p className="kb-arquivo-nome" title={fonte.caminho}>{fonte.nome}</p>
                          <p className="kb-arquivo-meta">
                            {fonte.estado === "erro" ? fonte.erro
                              : fonte.estado === "importando" ? `Importando… ${numero(fonte.trechos)} trechos`
                              : `${fonte.tipo} · ${tamanhoLegivel(fonte.tamanho)} · ${numero(fonte.trechos)} trechos`}
                          </p>
                        </div>
                        <button type="button" className="kb-remover" aria-label={`Remover ${fonte.nome}`} title="Remover da base"
                          disabled={fonte.estado === "importando"}
                          onClick={() => void removerFonte(fonte.id).then(recarregar).catch((motivo) => setErro(String(motivo)))}>
                          <TrashIcon className="h-3.5 w-3.5" aria-hidden />
                        </button>
                        {fonte.estado === "importando" && <span className="kb-arquivo-progresso" aria-hidden />}
                      </li>
                    );
                  })}
                  <li>
                    <button type="button" className="kb-soltar-linha" onClick={() => void escolher()}>
                      <FolderPlusIcon className="h-4 w-4" aria-hidden />Solte mais arquivos em qualquer lugar da tela, ou clique para escolher
                    </button>
                  </li>
                </ul>
              )}
            </div>
            {arrastando && <div className="kb-soltar-cobre" aria-hidden><Soltar /></div>}
          </section>
        </>
      )}
    </div>
  );
}

/** Convite para soltar arquivos: vazio da base e camada enquanto arrasta. */
function Soltar({ onEscolher }: { onEscolher?: () => void }) {
  return (
    <div className="kb-soltar">
      <span className="kb-soltar-icone" aria-hidden><BookIcon className="h-7 w-7" /></span>
      <p className="kb-soltar-titulo">{onEscolher ? "Solte arquivos em qualquer lugar da tela" : "Pode soltar"}</p>
      <ul className="kb-tipos" aria-label="Tipos aceitos">{TIPOS.map((tipo) => <li key={tipo}>{tipo}</li>)}</ul>
      {onEscolher && <Button size="sm" variant="primary" onClick={onEscolher}>Escolher arquivos</Button>}
    </div>
  );
}

/** Interruptor compacto de cabeçalho. O checkbox nativo fica por baixo (teclado e leitor de tela continuam). */
function Chave({ rotulo, aria, dica, ligado, desabilitado, onAlternar }: {
  rotulo: string; aria: string; dica: string; ligado: boolean; desabilitado: boolean; onAlternar: () => void;
}) {
  return (
    <label className={`kb-chave${ligado ? " is-ligada" : ""}${desabilitado ? " is-travada" : ""}`} title={dica}>
      <input type="checkbox" className="kb-chave-input" aria-label={aria} checked={ligado} disabled={desabilitado} onChange={onAlternar} />
      <span className="kb-chave-trilho" aria-hidden><span className="kb-chave-bolinha" /></span>
      {rotulo}
    </label>
  );
}
