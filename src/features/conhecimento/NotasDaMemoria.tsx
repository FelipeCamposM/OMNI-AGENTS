import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BulletListIcon, CircuitIcon, CloseIcon, TargetIcon } from "../../components/ui/PixelIcon";
import { Input } from "../../components/ui/Input";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { Select } from "../../components/ui/Select";
import { listarNotas } from "./conhecimentoService";
import "./conhecimento.css";
import { ALPHA_MINIMO, limites, montarGrafo, notasLigadas, passo, tagsDa, type Grafo, type NotaDaMemoria } from "./grafoDeNotas";

/** Cores vivas por projeto, na ordem dos projetos; passou de 10, repete. */
const CORES = ["#ff7a2e", "#3b82f6", "#22c55e", "#e11d8f", "#a855f7", "#eab308", "#06b6d4", "#ef4444", "#14b8a6", "#f97316"];
const corDo = (grupo: number) => (grupo < 0 ? null : CORES[grupo % CORES.length]);
const LISTA_POR_VEZ = 150;

const casa = (nota: NotaDaMemoria, termo: string) =>
  !termo || nota.titulo.toLowerCase().includes(termo) || nota.tags.toLowerCase().includes(termo) || nota.corpo.toLowerCase().includes(termo);

/** Notas da memória compartilhada: lista com busca e grafo (estilo Obsidian) num canvas só. `extra` entra na linha de filtros. */
export function NotasDaMemoria({ extra }: { extra?: ReactNode }) {
  const [notas, setNotas] = useState<NotaDaMemoria[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [modo, setModo] = useState<"grafo" | "lista">("grafo");
  const [busca, setBusca] = useState("");
  const [projeto, setProjeto] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);
  const [mostrar, setMostrar] = useState(LISTA_POR_VEZ);

  useEffect(() => { listarNotas().then(setNotas).catch((motivo) => setErro(String(motivo))); }, []);
  const grafo = useMemo(() => (notas ? montarGrafo(notas) : null), [notas]);
  const termo = busca.trim().toLowerCase();
  const filtradas = useMemo(() => (notas ?? []).filter((n) => (!projeto || (n.projeto.trim() || "sem projeto") === projeto) && casa(n, termo)), [notas, projeto, termo]);
  const visiveis = useMemo(() => new Set(filtradas.map((n) => n.slug)), [filtradas]);
  const filtrando = Boolean(termo || projeto);
  const notaAberta = aberta ? notas?.find((n) => n.slug === aberta) ?? null : null;

  return (
    <>
      <div className="historico-filtros glass kb-filtros">
        <Input size="sm" type="search" value={busca} onChange={(e) => { setBusca(e.target.value); setMostrar(LISTA_POR_VEZ); }}
          placeholder="Buscar nas notas…" aria-label="Buscar nas notas" className="min-w-0 flex-[2_1_14rem]" />
        {grafo && grafo.projetos.length > 1 && (
          <Select size="sm" value={projeto} onChange={setProjeto} searchable searchPlaceholder="Digite o projeto…" aria-label="Projeto"
            className="min-w-0 flex-[1_1_10rem]" options={[{ value: "", label: "Todos os projetos" }, ...grafo.projetos.map((p) => ({ value: p, label: p }))]} />
        )}
        <SegmentedControl grow={false} value={modo} onChange={setModo} options={[
          { value: "grafo", label: "Grafo", icon: <CircuitIcon className="h-3.5 w-3.5" aria-hidden /> },
          { value: "lista", label: "Lista", icon: <BulletListIcon className="h-3.5 w-3.5" aria-hidden /> },
        ]} />
        {extra}
      </div>

      <section className="kb-notas glass" aria-label="Notas da memória">
        <p className="historico-contagem">{notas ? `${filtrando ? `${filtradas.length} de ` : ""}${notas.length.toLocaleString("pt-BR")} notas` : "Carregando…"}</p>
      {erro && <p role="alert" className="kb-erro">{erro}</p>}
      {notas?.length === 0 && <p className="kb-dica kb-notas-vazio">Nenhuma nota ainda. Com a memória ligada, as conversas guardam aqui o que vale lembrar.</p>}

      <div className="kb-notas-corpo">
        {grafo && notas && notas.length > 0 && (modo === "grafo"
          ? <TelaDoGrafo grafo={grafo} visiveis={filtrando ? visiveis : null} selecionada={aberta} onAbrir={setAberta} />
          : (
            <ul className="kb-notas-lista" aria-label="Notas">
              {filtradas.slice(0, mostrar).map((nota) => (
                <li key={nota.slug}>
                  <button type="button" className={aberta === nota.slug ? "is-aberta" : ""} onClick={() => setAberta(nota.slug)}>
                    <span className="kb-notas-ponto" ref={(el) => { el?.style.setProperty("--cor", corDo(grafo.projetos.indexOf(nota.projeto.trim() || "sem projeto")) ?? "gray"); }} aria-hidden />
                    <span className="kb-notas-item">
                      <b>{nota.titulo}</b>
                      <small>{nota.projeto || "sem projeto"} · {new Date(nota.atualizado_ms).toLocaleDateString("pt-BR")}{tagsDa(nota).length ? ` · #${tagsDa(nota).join(" #")}` : ""}</small>
                    </span>
                  </button>
                </li>
              ))}
              {filtradas.length > mostrar && (
                <li><button type="button" className="kb-notas-mais" onClick={() => setMostrar((m) => m + LISTA_POR_VEZ)}>Mostrar mais {Math.min(LISTA_POR_VEZ, filtradas.length - mostrar)}</button></li>
              )}
              {filtradas.length === 0 && <li className="kb-dica">Nenhuma nota com esse filtro.</li>}
            </ul>
          ))}
        {notaAberta && grafo && <PainelDaNota nota={notaAberta} grafo={grafo} onAbrir={setAberta} onFechar={() => setAberta(null)} onTag={(tag) => { setBusca(tag); setMostrar(LISTA_POR_VEZ); }} />}
      </div>
      </section>
    </>
  );
}

function PainelDaNota({ nota, grafo, onAbrir, onFechar, onTag }: {
  nota: NotaDaMemoria; grafo: Grafo; onAbrir: (slug: string) => void; onFechar: () => void; onTag: (tag: string) => void;
}) {
  const indice = grafo.nos.findIndex((no) => no.nota?.slug === nota.slug);
  const ligadas = indice >= 0 ? notasLigadas(grafo, indice) : [];
  return (
    <aside className="kb-nota" aria-label={nota.titulo}>
      <header>
        <h2>{nota.titulo}</h2>
        <button type="button" className="kb-fechar" onClick={onFechar} aria-label="Fechar nota"><CloseIcon className="h-3 w-3" aria-hidden /></button>
      </header>
      <p className="kb-nota-meta">
        {nota.projeto || "sem projeto"} · {new Date(nota.atualizado_ms).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
        {nota.origem === "auto" ? " · guardada por uma conversa" : nota.origem ? ` · ${nota.origem}` : ""}
      </p>
      {tagsDa(nota).length > 0 && (
        <p className="kb-nota-tags">{tagsDa(nota).map((tag) => <button key={tag} type="button" onClick={() => onTag(tag)} title="Filtrar por esta tag">#{tag}</button>)}</p>
      )}
      <div className="prose prose-invert max-w-none text-xs kb-nota-texto">
        <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>{nota.corpo}</ReactMarkdown>
      </div>
      {ligadas.length > 0 && (
        <>
          <h3 className="kb-secao">Ligadas</h3>
          <ul className="kb-nota-ligadas">
            {ligadas.map((no) => <li key={no.id}><button type="button" onClick={() => no.nota && onAbrir(no.nota.slug)}>{no.rotulo}</button></li>)}
          </ul>
        </>
      )}
    </aside>
  );
}

interface Camera { x: number; y: number; k: number }

/**
 * Canvas único: sem um elemento por nó, então milhares de notas não pesam no React. Só redesenha
 * quando algo muda (simulação assentando, mouse, zoom); assentado, fica parado sem gastar CPU.
 */
function TelaDoGrafo({ grafo, visiveis, selecionada, onAbrir }: {
  grafo: Grafo; visiveis: Set<string> | null; selecionada: string | null; onAbrir: (slug: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const estado = useRef({ camera: { x: 0, y: 0, k: 1 } as Camera, mexeu: false, sobre: -1, sujo: true, alpha: 1, largura: 0, altura: 0 });
  const props = useRef({ visiveis, selecionada, onAbrir });
  props.current = { visiveis, selecionada, onAbrir };
  const [dica, setDica] = useState<{ x: number; y: number; texto: string } | null>(null);
  const redesenhar = useRef<() => void>(() => {});

  useEffect(() => { estado.current.sujo = true; redesenhar.current(); }, [visiveis, selecionada]);

  useEffect(() => {
    const tela = canvas.current!;
    const ctx = tela.getContext("2d");
    if (!ctx) return;
    const s = estado.current;
    s.alpha = 1; s.mexeu = false; s.sobre = -1;
    const raiz = getComputedStyle(document.documentElement);
    const rgb = (nome: string, a = 1) => `rgb(${raiz.getPropertyValue(nome).trim() || "128 128 128"} / ${a})`;
    const corTexto = rgb("--c-text-primary"), corMudo = rgb("--c-text-muted"), corAcento = rgb("--c-accent");
    const corLinha = rgb("--c-text-muted", 0.16), corLinhaForte = rgb("--c-accent", 0.75), corFundo = rgb("--c-bg-primary", 0.85);
    const { nos, arestas, vizinhos } = grafo;

    const enquadrar = () => {
      const b = limites(nos);
      const k = Math.min(s.largura / (b.x1 - b.x0 + 80), s.altura / (b.y1 - b.y0 + 80), 2.5);
      s.camera = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, k: Math.max(0.05, k) };
    };
    const paraTela = (x: number, y: number) => [(x - s.camera.x) * s.camera.k + s.largura / 2, (y - s.camera.y) * s.camera.k + s.altura / 2] as const;
    const paraMundo = (x: number, y: number) => [(x - s.largura / 2) / s.camera.k + s.camera.x, (y - s.altura / 2) / s.camera.k + s.camera.y] as const;

    function desenhar() {
      const { k } = s.camera;
      const { visiveis: filtro, selecionada: sel } = props.current;
      const foco = s.sobre >= 0 ? s.sobre : sel ? nos.findIndex((n) => n.nota?.slug === sel) : -1;
      const perto = foco >= 0 ? new Set([foco, ...vizinhos[foco]]) : null;
      // Calculado uma vez por quadro: o teste por linha olharia os vizinhos de cada ponte de novo.
      const apagados = new Uint8Array(nos.length);
      if (perto) for (let i = 0; i < nos.length; i++) apagados[i] = perto.has(i) ? 0 : 1;
      else if (filtro) for (let i = 0; i < nos.length; i++) {
        apagados[i] = nos[i].tipo === "nota" ? (filtro.has(nos[i].nota!.slug) ? 0 : 1) : vizinhos[i].some((v) => nos[v].nota && filtro.has(nos[v].nota!.slug)) ? 0 : 1;
      }
      const apagado = (i: number) => apagados[i] === 1;
      const dpr = window.devicePixelRatio || 1;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.clearRect(0, 0, s.largura, s.altura);
      ctx!.setTransform(dpr * k, 0, 0, dpr * k, dpr * (s.largura / 2 - s.camera.x * k), dpr * (s.altura / 2 - s.camera.y * k));

      // Linhas num traço só; as do foco por cima, na cor de destaque.
      ctx!.lineWidth = 1 / k;
      ctx!.strokeStyle = corLinha;
      ctx!.beginPath();
      for (let e = 0; e < arestas.length; e += 2) {
        const a = nos[arestas[e]], b = nos[arestas[e + 1]];
        if (apagado(arestas[e]) || apagado(arestas[e + 1])) continue;
        ctx!.moveTo(a.x, a.y); ctx!.lineTo(b.x, b.y);
      }
      ctx!.stroke();
      if (foco >= 0) {
        ctx!.strokeStyle = corLinhaForte; ctx!.lineWidth = 1.5 / k;
        ctx!.beginPath();
        for (const v of vizinhos[foco]) { ctx!.moveTo(nos[foco].x, nos[foco].y); ctx!.lineTo(nos[v].x, nos[v].y); }
        ctx!.stroke();
      }

      // Pontos agrupados por cor: um `fill` por cor em vez de um por nó.
      const porCor = new Map<string, number[]>();
      for (let i = 0; i < nos.length; i++) {
        const cor = apagado(i) ? "apagado" : nos[i].tipo === "tag" ? "tag" : corDo(nos[i].grupo)!;
        const lista = porCor.get(cor);
        if (lista) lista.push(i); else porCor.set(cor, [i]);
      }
      for (const [cor, lista] of porCor) {
        ctx!.fillStyle = cor === "apagado" ? rgb("--c-text-muted", 0.12) : cor === "tag" ? corMudo : cor;
        ctx!.beginPath();
        for (const i of lista) { const n = nos[i]; ctx!.moveTo(n.x + n.raio, n.y); ctx!.arc(n.x, n.y, n.raio, 0, Math.PI * 2); }
        ctx!.fill();
      }
      if (foco >= 0) {
        const n = nos[foco];
        ctx!.strokeStyle = corAcento; ctx!.lineWidth = 2 / k;
        ctx!.beginPath(); ctx!.arc(n.x, n.y, n.raio + 3 / k, 0, Math.PI * 2); ctx!.stroke();
      }

      // Rótulos em pixels de tela (tamanho fixo), só os que estão na janela e cabem no zoom.
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.textAlign = "center"; ctx!.textBaseline = "top";
      for (let i = 0; i < nos.length; i++) {
        const n = nos[i];
        const destaque = perto?.has(i);
        const mostra = destaque || (!apagado(i) && (n.tipo === "projeto" ? k > 0.25 : n.tipo === "tag" ? k > 0.7 : k > 1.6));
        if (!mostra) continue;
        const [x, y] = paraTela(n.x, n.y);
        if (x < -100 || y < -20 || x > s.largura + 100 || y > s.altura + 20) continue;
        ctx!.font = n.tipo === "projeto" ? "600 12px system-ui, sans-serif" : "11px system-ui, sans-serif";
        const texto = n.rotulo.length > 42 ? `${n.rotulo.slice(0, 40)}…` : n.rotulo;
        const yTexto = y + n.raio * k + 3;
        const largura = ctx!.measureText(texto).width;
        ctx!.fillStyle = corFundo;
        ctx!.fillRect(x - largura / 2 - 3, yTexto - 1, largura + 6, 15);
        ctx!.fillStyle = i === foco ? corAcento : n.tipo === "nota" ? corTexto : corMudo;
        ctx!.fillText(texto, x, yTexto);
      }
    }

    let quadro = 0;
    const laco = () => {
      quadro = 0;
      if (s.alpha > ALPHA_MINIMO) {
        // Vários passos por quadro: assenta rápido, e só depois disso o laço para de vez.
        for (let i = 0; i < 3 && s.alpha > ALPHA_MINIMO; i++) s.alpha = passo(grafo, s.alpha);
        if (!s.mexeu) enquadrar();
        s.sujo = true;
      }
      if (s.sujo) { s.sujo = false; desenhar(); }
      if (s.alpha > ALPHA_MINIMO) quadro = requestAnimationFrame(laco);
    };
    redesenhar.current = () => { if (!quadro) quadro = requestAnimationFrame(laco); };

    const medir = () => {
      const caixa = tela.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      s.largura = caixa.width; s.altura = caixa.height;
      tela.width = Math.max(1, Math.round(caixa.width * dpr)); tela.height = Math.max(1, Math.round(caixa.height * dpr));
      if (!s.mexeu) enquadrar();
      s.sujo = true; redesenhar.current();
    };
    const observador = new ResizeObserver(medir);
    observador.observe(tela);
    medir();

    const noEm = (px: number, py: number) => {
      const [x, y] = paraMundo(px, py);
      let melhor = -1, menor = Infinity;
      for (let i = 0; i < nos.length; i++) {
        const n = nos[i], d = Math.hypot(n.x - x, n.y - y);
        if (d < n.raio + 5 / s.camera.k && d < menor) { menor = d; melhor = i; }
      }
      return melhor;
    };
    const ponto = (e: PointerEvent | WheelEvent) => { const c = tela.getBoundingClientRect(); return [e.clientX - c.left, e.clientY - c.top] as const; };

    let arraste: { no: number; x: number; y: number; andou: boolean } | null = null;
    const apertar = (e: PointerEvent) => {
      const [x, y] = ponto(e);
      arraste = { no: noEm(x, y), x, y, andou: false };
      tela.setPointerCapture(e.pointerId);
    };
    const mover = (e: PointerEvent) => {
      const [x, y] = ponto(e);
      if (arraste) {
        const dx = x - arraste.x, dy = y - arraste.y;
        if (!arraste.andou && Math.hypot(dx, dy) < 4) return;
        arraste.andou = true; s.mexeu = true;
        if (arraste.no >= 0) { const n = nos[arraste.no]; n.x += dx / s.camera.k; n.y += dy / s.camera.k; }
        else { s.camera.x -= dx / s.camera.k; s.camera.y -= dy / s.camera.k; }
        arraste.x = x; arraste.y = y;
        setDica(null);
        s.sujo = true; redesenhar.current();
        return;
      }
      const achado = noEm(x, y);
      if (achado !== s.sobre) {
        s.sobre = achado;
        tela.style.cursor = achado >= 0 ? "pointer" : "grab";
        setDica(achado >= 0 && nos[achado].tipo === "nota" ? { x, y, texto: nos[achado].rotulo } : null);
        s.sujo = true; redesenhar.current();
      }
    };
    const soltar = (e: PointerEvent) => {
      if (arraste && !arraste.andou && arraste.no >= 0) {
        const n = nos[arraste.no];
        if (n.nota) props.current.onAbrir(n.nota.slug);
      }
      arraste = null;
      if (tela.hasPointerCapture(e.pointerId)) tela.releasePointerCapture(e.pointerId);
    };
    const sair = () => { if (s.sobre !== -1) { s.sobre = -1; setDica(null); s.sujo = true; redesenhar.current(); } };
    const rolar = (e: WheelEvent) => {
      e.preventDefault();
      const [x, y] = ponto(e);
      const [mx, my] = paraMundo(x, y);
      s.camera.k = Math.min(8, Math.max(0.05, s.camera.k * Math.exp(-e.deltaY * 0.0015)));
      // Mantém o ponto embaixo do mouse no lugar.
      s.camera.x = mx - (x - s.largura / 2) / s.camera.k;
      s.camera.y = my - (y - s.altura / 2) / s.camera.k;
      s.mexeu = true; s.sujo = true; redesenhar.current();
    };
    tela.addEventListener("pointerdown", apertar);
    tela.addEventListener("pointermove", mover);
    tela.addEventListener("pointerup", soltar);
    tela.addEventListener("pointerleave", sair);
    tela.addEventListener("wheel", rolar, { passive: false });
    const centrar = () => { s.mexeu = false; enquadrar(); s.sujo = true; redesenhar.current(); };
    tela.addEventListener("omni-enquadrar", centrar);
    return () => {
      cancelAnimationFrame(quadro); quadro = 0;
      observador.disconnect();
      tela.removeEventListener("pointerdown", apertar);
      tela.removeEventListener("pointermove", mover);
      tela.removeEventListener("pointerup", soltar);
      tela.removeEventListener("pointerleave", sair);
      tela.removeEventListener("wheel", rolar);
      tela.removeEventListener("omni-enquadrar", centrar);
    };
  }, [grafo]);

  return (
    <div className="kb-grafo">
      <canvas ref={canvas} className="kb-grafo-tela" aria-label="Grafo das notas: arraste para mover, role para aproximar, clique numa nota para abrir" />
      {dica && <span className="kb-grafo-dica" ref={(el) => { el?.style.setProperty("left", `${dica.x + 12}px`); el?.style.setProperty("top", `${dica.y + 12}px`); }}>{dica.texto}</span>}
      <button type="button" className="kb-grafo-centrar" title="Enquadrar tudo" aria-label="Enquadrar tudo"
        onClick={() => canvas.current?.dispatchEvent(new Event("omni-enquadrar"))}>
        <TargetIcon className="h-3.5 w-3.5" aria-hidden />
      </button>
      <p className="kb-grafo-legenda">Pontos coloridos: notas (cor do projeto). Cinza: tags. Maiores: projetos.</p>
    </div>
  );
}
