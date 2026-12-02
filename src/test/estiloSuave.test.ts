import postcss from "postcss";
import { describe, expect, it } from "vitest";
// @ts-expect-error plugin em JS puro, sem tipos
import estiloSuave, { sombraDura } from "../../postcss-estilo.js";

const processar = async (css: string) => (await postcss([estiloSuave()]).process(css, { from: undefined })).css;

describe("plugin do estilo suave", () => {
  it("reconhece só sombra dura (offset sem desfoque)", () => {
    expect(sombraDura("4px 4px 0 rgb(var(--c-outline))")).toBe("md");
    expect(sombraDura("2px 2px 0 0 rgb(var(--c-outline) / .5)")).toBe("sm");
    expect(sombraDura("calc(var(--pixel-shadow) * 1.5) calc(var(--pixel-shadow) * 1.5) 0 rgb(var(--c-outline))")).toBe("lg");
    expect(sombraDura("0 12px 40px rgb(0 0 0 / .45)")).toBeNull();
    expect(sombraDura("0 0 0 3px rgb(var(--c-accent) / .25)")).toBeNull();
    expect(sombraDura("inset 0 2px 0 red")).toBeNull();
  });

  it("no pixel o valor original segue como fallback; no suave ganha canto", async () => {
    const css = await processar(".a{border:2px solid red;box-shadow:4px 4px 0 red, 0 0 14px blue;transition:transform 90ms steps(2)}");
    expect(css).toContain("border:var(--borda-suave, 2px) solid red");
    expect(css).toContain("box-shadow:var(--sombra-suave-md, 4px 4px 0 red), 0 0 14px blue");
    expect(css).toContain("var(--passos-suave, steps(2))");
    expect(css).toContain(':root[data-estilo="suave"] .a{border-radius:var(--raio-suave)}');
  });

  it("não mexe em keyframes, em quem já tem raio nem em borda de um lado só", async () => {
    const css = await processar(".b{border-radius:50%;box-shadow:8px 8px 0 red}@keyframes k{to{box-shadow:2px 2px 0 red}}.d{border-bottom:2px solid red}");
    expect(css).not.toContain(".b{border-radius:var");
    expect(css).toContain("to{box-shadow:2px 2px 0 red}");
    expect(css).not.toContain('suave"] .d');
  });
});

describe("estilo no web/celular", () => {
  it("segue o que o PC publicou; PC antigo (sem estilo) fica pixel", async () => {
    const { aplicarTema, estiloDoTema } = await import("../mobile/tema");
    expect(estiloDoTema({ accent: "roxo" })).toBe("pixel");
    delete document.documentElement.dataset.estilo;
    aplicarTema({ estilo: "suave" });
    expect(document.documentElement.dataset.estilo).toBe("suave");
  });
});

describe("plugin: cantos retos e marcadores", () => {
  it("raio 0 vira o raio suave; quadradinho pintado vira bolinha", async () => {
    const css = await processar(".r{border-radius:0}.p{width:6px;height:6px;background:red}.g{width:20px;height:20px;background:red}");
    expect(css).toContain(".r{border-radius:var(--raio-suave, 0)}");
    expect(css).toContain(':root[data-estilo="suave"] .p{border-radius:999px}');
    expect(css).not.toContain('suave"] .g');
  });
});

describe("plugin: estados não trocam o canto", () => {
  it("hover com sombra maior não ganha raio próprio (o cartão não incha)", async () => {
    const css = await processar(".a{border:2px solid red}.a:hover{box-shadow:0 6px 0 #000}");
    expect(css).toContain(':root[data-estilo="suave"] .a{border-radius:var(--raio-suave)}');
    expect(css).not.toContain('suave"] .a:hover');
  });
});
