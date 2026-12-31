/*
 * Grafo das notas da memória, no jeito do Obsidian: cada nota é um ponto, e as tags usadas por mais de
 * uma nota e os projetos viram pontos-ponte. Ligar nota com nota por tag em comum explodiria (uma tag
 * em 40 notas daria 780 linhas); pela ponte são 40. `[[slug]]` no texto liga uma nota direto na outra.
 *
 * O layout é força simples com repulsão só entre vizinhos de uma grade (sem o O(n²) de todos contra
 * todos) e para sozinho quando assenta: nada roda depois disso.
 */

export interface NotaDaMemoria {
  slug: string;
  titulo: string;
  corpo: string;
  tags: string;
  projeto: string;
  origem: string;
  conversa: string;
  atualizado_ms: number;
}

export interface No {
  id: string;
  tipo: "nota" | "tag" | "projeto";
  rotulo: string;
  /** Índice do projeto: escolhe a cor. Tag não tem (-1). */
  grupo: number;
  grau: number;
  raio: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  nota?: NotaDaMemoria;
}

export interface Grafo {
  nos: No[];
  /** Pares de índices em `nos`, achatados: [a0, b0, a1, b1, …]. */
  arestas: Int32Array;
  /** Vizinhos de cada nó (índices), para destacar ao passar o mouse. */
  vizinhos: number[][];
  projetos: string[];
}

export const tagsDa = (nota: NotaDaMemoria) => nota.tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
const projetoDa = (nota: NotaDaMemoria) => nota.projeto.trim() || "sem projeto";

export function montarGrafo(notas: NotaDaMemoria[]): Grafo {
  const projetos = [...new Set(notas.map(projetoDa))].sort((a, b) => a.localeCompare(b));
  const grupoDe = new Map(projetos.map((p, i) => [p, i]));
  const usoDaTag = new Map<string, number>();
  for (const nota of notas) for (const tag of tagsDa(nota)) usoDaTag.set(tag, (usoDaTag.get(tag) ?? 0) + 1);

  const nos: No[] = [];
  const indice = new Map<string, number>();
  const novo = (id: string, tipo: No["tipo"], rotulo: string, grupo: number, nota?: NotaDaMemoria) => {
    indice.set(id, nos.length);
    nos.push({ id, tipo, rotulo, grupo, grau: 0, raio: 0, x: 0, y: 0, vx: 0, vy: 0, nota });
    return nos.length - 1;
  };
  for (const p of projetos) novo(`projeto:${p}`, "projeto", p, grupoDe.get(p)!);
  for (const [tag, uso] of usoDaTag) if (uso > 1) novo(`tag:${tag}`, "tag", `#${tag}`, -1);
  for (const nota of notas) novo(`nota:${nota.slug}`, "nota", nota.titulo, grupoDe.get(projetoDa(nota))!, nota);

  const pares: number[] = [];
  const vistos = new Set<string>();
  const ligar = (a: number, b: number) => {
    if (a === b) return;
    const chave = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (vistos.has(chave)) return;
    vistos.add(chave);
    pares.push(a, b);
    nos[a].grau++; nos[b].grau++;
  };
  for (const nota of notas) {
    const eu = indice.get(`nota:${nota.slug}`)!;
    ligar(eu, indice.get(`projeto:${projetoDa(nota)}`)!);
    for (const tag of tagsDa(nota)) { const t = indice.get(`tag:${tag}`); if (t !== undefined) ligar(eu, t); }
    for (const [, alvo] of nota.corpo.matchAll(/\[\[([^\]|#]+)/g)) {
      const outra = indice.get(`nota:${alvo.trim()}`);
      if (outra !== undefined) ligar(eu, outra);
    }
  }

  const vizinhos: number[][] = nos.map(() => []);
  for (let i = 0; i < pares.length; i += 2) { vizinhos[pares[i]].push(pares[i + 1]); vizinhos[pares[i + 1]].push(pares[i]); }
  for (const no of nos) {
    no.raio = no.tipo === "nota" ? 3.5 + Math.min(no.grau, 8) * 0.25 : (no.tipo === "projeto" ? 7 : 4) + Math.sqrt(no.grau) * 1.3;
  }
  posicionar(nos, projetos.length);
  return { nos, arestas: Int32Array.from(pares), vizinhos, projetos };
}

/** Começo já arrumado: projetos num círculo, cada nota perto do seu, tags no meio. Menos passos até assentar. */
function posicionar(nos: No[], totalDeProjetos: number) {
  const raioDoCirculo = 120 + totalDeProjetos * 40;
  const angulo = (grupo: number) => (grupo / Math.max(1, totalDeProjetos)) * Math.PI * 2;
  let n = 0;
  for (const no of nos) {
    n++;
    // Espiral de girassol (ângulo de ouro): espalha sem sobrepor nem precisar de aleatório.
    const giro = n * 2.399963, distancia = 6 * Math.sqrt(n % 400);
    if (no.tipo === "tag") { no.x = Math.cos(giro) * distancia * 2; no.y = Math.sin(giro) * distancia * 2; continue; }
    const cx = Math.cos(angulo(no.grupo)) * raioDoCirculo, cy = Math.sin(angulo(no.grupo)) * raioDoCirculo;
    no.x = cx + (no.tipo === "nota" ? Math.cos(giro) * distancia : 0);
    no.y = cy + (no.tipo === "nota" ? Math.sin(giro) * distancia : 0);
  }
}

const CELULA = 70;
const REPULSAO = 900;
const MOLA = 0.06;

/** Um passo da simulação. Devolve o novo `alpha`; abaixo de `ALPHA_MINIMO` o layout assentou. */
export const ALPHA_MINIMO = 0.02;
export function passo(grafo: Grafo, alpha: number): number {
  const { nos, arestas } = grafo;
  // Grade espacial: cada nó só empurra quem está na própria célula e nas 8 em volta.
  const grade = new Map<number, number[]>();
  const chave = (cx: number, cy: number) => cx * 73856093 ^ cy * 19349663;
  for (let i = 0; i < nos.length; i++) {
    const k = chave(Math.floor(nos[i].x / CELULA), Math.floor(nos[i].y / CELULA));
    const lista = grade.get(k);
    if (lista) lista.push(i); else grade.set(k, [i]);
  }
  for (let i = 0; i < nos.length; i++) {
    const a = nos[i];
    const cx = Math.floor(a.x / CELULA), cy = Math.floor(a.y / CELULA);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const lista = grade.get(chave(cx + dx, cy + dy));
      if (!lista) continue;
      for (const j of lista) {
        if (j <= i) continue;
        const b = nos[j];
        let ex = a.x - b.x, ey = a.y - b.y;
        let d2 = ex * ex + ey * ey;
        if (d2 > CELULA * CELULA * 2.25) continue;
        if (d2 < 0.01) { ex = (i % 7) - 3 || 1; ey = (j % 5) - 2 || 1; d2 = ex * ex + ey * ey; }
        // Piso na distância: dois pontos quase em cima um do outro eram arremessados para longe.
        const f = (REPULSAO * alpha) / Math.max(d2, 100);
        a.vx += ex * f; a.vy += ey * f; b.vx -= ex * f; b.vy -= ey * f;
      }
    }
  }
  for (let e = 0; e < arestas.length; e += 2) {
    const a = nos[arestas[e]], b = nos[arestas[e + 1]];
    const ex = b.x - a.x, ey = b.y - a.y;
    const d = Math.sqrt(ex * ex + ey * ey) || 1;
    const ideal = a.tipo === "projeto" || b.tipo === "projeto" ? 90 : 45;
    const f = ((d - ideal) / d) * MOLA * alpha;
    // Ponte com muitos ligados quase não se mexe: são as notas que vão até ela.
    const pa = 1 / Math.max(1, a.grau * 0.5), pb = 1 / Math.max(1, b.grau * 0.5);
    a.vx += ex * f * pa; a.vy += ey * f * pa; b.vx -= ex * f * pb; b.vy -= ey * f * pb;
  }
  for (const no of nos) {
    no.vx = (no.vx - no.x * 0.002 * alpha) * 0.6;
    no.vy = (no.vy - no.y * 0.002 * alpha) * 0.6;
    no.x += no.vx; no.y += no.vy;
  }
  return alpha * 0.985;
}

/** Retângulo que contém todos os nós, para enquadrar a câmera. */
export function limites(nos: No[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const no of nos) { x0 = Math.min(x0, no.x); y0 = Math.min(y0, no.y); x1 = Math.max(x1, no.x); y1 = Math.max(y1, no.y); }
  return nos.length ? { x0, y0, x1, y1 } : { x0: -1, y0: -1, x1: 1, y1: 1 };
}

/** Notas que dividem tag com esta, mais as de `[[link]]`, das mais parecidas para as menos. */
export function notasLigadas(grafo: Grafo, indiceDaNota: number, limite = 8): No[] {
  const contagem = new Map<number, number>();
  for (const vizinho of grafo.vizinhos[indiceDaNota]) {
    const no = grafo.nos[vizinho];
    if (no.tipo === "nota") contagem.set(vizinho, (contagem.get(vizinho) ?? 0) + 3);
    else if (no.tipo === "tag") for (const outra of grafo.vizinhos[vizinho]) if (outra !== indiceDaNota) contagem.set(outra, (contagem.get(outra) ?? 0) + 1);
  }
  return [...contagem].sort((a, b) => b[1] - a[1]).slice(0, limite).map(([i]) => grafo.nos[i]);
}
