/**
 * Estilo "suave" sem reescrever o CSS pixel do app: este plugin passa por todo CSS (o nosso e o do
 * Tailwind) e deixa trocáveis as três marcas do pixel. No estilo pixel as variáveis não existem e o
 * fallback é o valor original, byte a byte; `src/estiloSuave.css` define as variáveis.
 *
 * - sombra dura (offset sem desfoque)  -> var(--sombra-suave-sm|md|lg, <original>)
 * - borda de 2-3px (ou --pixel-border) -> var(--borda-suave, <largura>)
 * - steps(N) das transições/animações   -> var(--passos-suave, steps(N))
 * - regra com caixa pixel (borda inteira ou sombra dura) sem border-radius ganha um cantinho
 *   arredondado só em :root[data-estilo="suave"].
 */
const COR = /^(rgba?|hsla?|color-mix|#|transparent$|currentcolor$|black$|white$|var\(--c-)/i;

/** Divide no separador de topo (vírgula ou espaço), respeitando parênteses. */
function dividir(valor, sep) {
  const partes = [];
  let nivel = 0, atual = "";
  for (const c of valor) {
    if (c === "(") nivel++;
    if (c === ")") nivel--;
    if (nivel === 0 && (sep === " " ? /\s/.test(c) : c === sep)) {
      if (atual.trim()) partes.push(atual.trim());
      atual = "";
    } else atual += c;
  }
  if (atual.trim()) partes.push(atual.trim());
  return partes;
}

const ehZero = (t) => /^-?0(\.0+)?(px|rem|em)?$/.test(t);

/** Tamanho da sombra dura (sm/md/lg) ou null quando a camada não é dura. */
export function sombraDura(camada) {
  const tokens = dividir(camada, " ");
  if (tokens.some((t) => /^inset$/i.test(t))) return null;
  const medidas = tokens.filter((t) => !COR.test(t));
  if (medidas.length < 2 || medidas.length > 4) return null;
  const [x, y, desfoque = "0"] = medidas;
  if (!ehZero(desfoque)) return null;
  if (ehZero(x) && ehZero(y)) return null;
  const txt = `${x} ${y}`;
  if (/\* ?1\.5|\* ?2/.test(txt)) return "lg";
  if (/--pixel-shadow/.test(txt)) return "md";
  const n = Math.max(...[x, y].map((t) => Math.abs(parseFloat(t)) || 0));
  return n <= 2 ? "sm" : n <= 5 ? "md" : "lg";
}

export function trocarSombras(valor) {
  let maior = null;
  const ordem = { sm: 1, md: 2, lg: 3 };
  const camadas = dividir(valor, ",").map((camada) => {
    const t = sombraDura(camada);
    if (!t) return camada;
    if (!maior || ordem[t] > ordem[maior]) maior = t;
    return `var(--sombra-suave-${t}, ${camada})`;
  });
  return { valor: camadas.join(", "), tamanho: maior };
}

const LARGURA = /^(2px|3px|var\(--pixel-border\)|calc\(var\(--pixel-border\)[^)]*\))$/;
export function trocarBorda(valor) {
  let mudou = false;
  const tokens = dividir(valor, " ").map((t) => {
    if (!LARGURA.test(t)) return t;
    mudou = true;
    return `var(--borda-suave, ${t})`;
  });
  return { valor: tokens.join(" "), mudou };
}

const BORDAS = new Set(["border", "border-width", ...["top", "right", "bottom", "left"].flatMap((l) => [`border-${l}`, `border-${l}-width`])]);
const pequeno = (v) => { const n = parseFloat(v); return /rem$/.test(v) ? n <= 0.5 : /px$/.test(v) ? n <= 8 : false; };
const PREFIXO = ':root[data-estilo="suave"]';

export default function estiloSuave() {
  return {
    postcssPlugin: "omni-estilo-suave",
    OnceExit(root, { Rule }) {
      root.walkRules((regra) => {
        if (regra.parent?.type === "atrule" && /keyframes/i.test(regra.parent.name)) return;
        if (regra.selector.includes(PREFIXO)) return;
        let caixa = null, temRaio = false, largura = null, altura = null, pinta = false;
        regra.walkDecls((d) => {
          const prop = d.prop.toLowerCase();
          if (prop === "width") largura = d.value;
          if (prop === "height") altura = d.value;
          if (prop === "background" || prop === "background-color") pinta = true;
          // Canto reto declarado de propósito (o jeito pixel) vira canto suave também.
          if (prop === "border-radius" && /^0(px)?$/.test(d.value.trim())) d.value = "var(--raio-suave, 0)";
          else if (prop === "border-radius") temRaio = true;
          if (prop === "box-shadow" || prop === "--tw-shadow") {
            const r = trocarSombras(d.value);
            if (r.tamanho) { d.value = r.valor; caixa = caixa === "lg" ? "lg" : r.tamanho; }
          } else if (BORDAS.has(prop)) {
            const r = trocarBorda(d.value);
            if (r.mudou) { d.value = r.valor; if (prop === "border") caixa ??= "md"; }
            // Caixa de borda fina inteira (chip, ícone emoldurado): canto menor.
            else if (prop === "border" && /^1px\s+(solid|dashed)/.test(d.value.trim())) caixa ??= "sm";
          }
          if (/^(transition|animation)(-timing-function)?$/.test(prop) && d.value.includes("steps(")) {
            d.value = d.value.replace(/steps\([^)]*\)/g, (s) => `var(--passos-suave, ${s})`);
          }
        });
        // Quadradinho de até 8px pintado (marcador, ponto de status) vira bolinha.
        if (!caixa && !temRaio && pinta && largura && largura === altura && pequeno(largura)) caixa = "ponto";
        if (!caixa || temRaio) return;
        // Regra só de estado (hover/foco/clique) não define a caixa: o raio vem da regra base. Senão a
        // sombra maior do hover trocava o canto (12px → 18px) e o cartão "inchava" ao passar o mouse.
        if (regra.selectors.every((s) => /:(hover|focus|focus-visible|focus-within|active)\b/.test(s))) return;
        const seletores = regra.selectors.filter((s) => !/^(:root|html|body)\b/.test(s.trim()));
        if (!seletores.length) return;
        regra.after(new Rule({
          selector: seletores.map((s) => `${PREFIXO} ${s.trim()}`).join(", "),
          nodes: [],
        }).append({ prop: "border-radius", value: caixa === "ponto" ? "999px" : caixa === "sm" ? "var(--raio-suave-sm)" : caixa === "lg" ? "var(--raio-suave-lg)" : "var(--raio-suave)" }));
      });
    },
  };
}
estiloSuave.postcss = true;
