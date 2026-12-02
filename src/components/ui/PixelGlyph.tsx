import type { ReactNode } from "react";

/*
 * Glifos pequenos desenhados em pixel (`crispEdges`, traço de 2 px), para os controles de janela e
 * de painel. Antes eram caracteres Unicode (▥ ▤ ▦ □ ×), que cada fonte desenha com tamanho e peso
 * diferentes — ficavam tortos e fora do estilo pixel do resto do app.
 */

function Glifo({ largura = 10, altura = 10, children, className }: { largura?: number; altura?: number; children: ReactNode; className?: string }) {
  return (
    <svg width={largura} height={altura} viewBox={`0 0 ${largura} ${altura}`} shapeRendering="crispEdges" fill="currentColor"
      aria-hidden className={className}>
      {children}
    </svg>
  );
}

/** No estilo Suave os glifos viram traço vetorial arredondado. Trocar de estilo recarrega a janela,
 *  então ler o atributo do `<html>` na renderização basta. */
const suave = () => typeof document !== "undefined" && document.documentElement.dataset.estilo === "suave";

function Traco({ tamanho = 12, children }: { tamanho?: number; children: ReactNode }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.4}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

/* Janela (10×10) */
export const GlifoMinimizar = () => suave() ? <Traco><path d="M2.5 6h7" /></Traco> : <Glifo><rect x="0" y="8" width="10" height="2" /></Glifo>;
export const GlifoMaximizar = () => suave() ? <Traco><rect x="2.5" y="2.5" width="7" height="7" rx="1.6" /></Traco>
  : <Glifo><path d="M0 0h10v10H0z M2 3v5h6V3z" fillRule="evenodd" /></Glifo>;
export const GlifoRestaurar = () => suave() ? (
  <Traco><rect x="1.8" y="3.8" width="6.4" height="6.4" rx="1.4" /><path d="M4 2.2h4.4a1.4 1.4 0 0 1 1.4 1.4V8" /></Traco>
) : (
  <Glifo>
    <path d="M3 0h7v7H8V2H3z" />
    <path d="M0 3h7v7H0z M2 5v3h3V5z" fillRule="evenodd" />
  </Glifo>
);
export const GlifoFechar = () => suave() ? <Traco><path d="M3 3l6 6M9 3l-6 6" /></Traco> : (
  <Glifo><path d="M0 0h2v2H0zM2 2h2v2H2zM4 4h2v2H4zM6 2h2v2H6zM8 0h2v2H8zM2 6h2v2H2zM0 8h2v2H0zM6 6h2v2H6zM8 8h2v2H8z" /></Glifo>
);

export const GlifoMais = () => suave() ? <Traco><path d="M6 2.5v7M2.5 6h7" /></Traco> : <Glifo><path d="M4 0h2v4h4v2H6v4H4V6H0V4h4z" /></Glifo>;

/* Layouts e divisões de painel (14×12: moldura + divisórias) */
const MOLDURA = <path d="M0 0h14v12H0z M2 2v8h10V2z" fillRule="evenodd" />;
const QUADRO = <rect x="1.5" y="2" width="11" height="9" rx="2" />;
function TracoLargo({ children }: { children: ReactNode }) {
  return (
    <svg width={14} height={13} viewBox="0 0 14 13" fill="none" stroke="currentColor" strokeWidth={1.4}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>{QUADRO}{children}</svg>
  );
}
export const GlifoColunas = () => suave() ? <TracoLargo><path d="M7 2v9" /></TracoLargo>
  : <Glifo largura={14} altura={12}>{MOLDURA}<rect x="6" y="2" width="2" height="8" /></Glifo>;
export const GlifoLinhas = () => suave() ? <TracoLargo><path d="M1.5 6.5h11" /></TracoLargo>
  : <Glifo largura={14} altura={12}>{MOLDURA}<rect x="2" y="5" width="10" height="2" /></Glifo>;
export const GlifoGrade = () => suave() ? <TracoLargo><path d="M7 2v9M1.5 6.5h11" /></TracoLargo> : (
  <Glifo largura={14} altura={12}>{MOLDURA}<rect x="6" y="2" width="2" height="8" /><rect x="2" y="5" width="10" height="2" /></Glifo>
);
/** Painel maximizado dentro do projeto: moldura cheia com cantos para fora. */
export const GlifoExpandir = () => suave() ? <Traco><path d="M2 5V2h3M7 2h3v3M10 7v3H7M5 10H2V7" /></Traco> : (
  <Glifo largura={12} altura={12}>
    <path d="M0 0h5v2H2v3H0zM7 0h5v5h-2V2H7zM0 7h2v3h3v2H0zM10 7h2v5H7v-2h3z" />
  </Glifo>
);
export const GlifoRecolher = () => suave() ? <Traco><path d="M5 2v3H2M10 5H7V2M7 10V7h3M2 7h3v3" /></Traco> : (
  <Glifo largura={12} altura={12}>
    <path d="M3 0h2v5H0V3h3zM7 0h2v3h3v2H7zM0 7h5v5H3V9H0zM7 7h5v2H9v3H7z" />
  </Glifo>
);
