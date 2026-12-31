import { describe, expect, it } from "vitest";
import { ALPHA_MINIMO, montarGrafo, notasLigadas, passo, type NotaDaMemoria } from "../features/conhecimento/grafoDeNotas";

const nota = (slug: string, tags: string, projeto = "omni", corpo = "texto"): NotaDaMemoria =>
  ({ slug, titulo: slug.toUpperCase(), corpo, tags, projeto, origem: "auto", conversa: "", atualizado_ms: 1 });

describe("grafo das notas", () => {
  it("liga pelas pontes de tag e projeto, sem tag de uma nota só, e segue [[links]]", () => {
    const grafo = montarGrafo([
      nota("a", "deploy,windows"), nota("b", "deploy"), nota("c", "unica", "outro", "veja [[a]]"),
    ]);
    const ids = grafo.nos.map((n) => n.id);
    expect(ids).toContain("tag:deploy");
    expect(ids).not.toContain("tag:windows");
    expect(ids).not.toContain("tag:unica");
    expect(grafo.projetos).toEqual(["omni", "outro"]);
    // a-omni, a-deploy, b-omni, b-deploy, c-outro, c-a
    expect(grafo.arestas.length / 2).toBe(6);
    const c = ids.indexOf("nota:c");
    expect(notasLigadas(grafo, c).map((n) => n.id)).toEqual(["nota:a"]);
    expect(notasLigadas(grafo, ids.indexOf("nota:b")).map((n) => n.id)).toEqual(["nota:a"]);
  });

  it("assenta em poucas centenas de passos com milhares de notas e não gera NaN", () => {
    const muitas = Array.from({ length: 2000 }, (_, i) => nota(`n${i}`, `t${i % 50},g${i % 7}`, `p${i % 6}`));
    const grafo = montarGrafo(muitas);
    let alpha = 1, passos = 0;
    const inicio = performance.now();
    while (alpha > ALPHA_MINIMO) { alpha = passo(grafo, alpha); passos++; }
    expect(passos).toBeLessThan(300);
    expect(grafo.nos.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true);
    // Folga grande: só pega um O(n²) que voltar por engano.
    expect(performance.now() - inicio).toBeLessThan(8000);
  });
});
