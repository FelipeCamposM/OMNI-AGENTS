import { expect, it } from "vitest";
import { juntarDia, textoDoDia } from "../features/relatorios/RelatorioDoDia";
import type { RelatorioIa } from "../features/relatorios/RelatoriosIa";

it("o dia junta só o que aconteceu desde a meia-noite e vira Markdown", () => {
  const desde = 1_000;
  const relatorio = {
    uso: { dias: [{ data: "hoje", tokens: 500, prompts: 7 }], por_hora: [] },
    commits: [{ caminho: "D:/proj/omni", commits: [{ em_ms: 2_000, ia: true }, { em_ms: 1_500, ia: false }, { em_ms: 10, ia: true }] }],
  } as unknown as RelatorioIa;
  const dia = juntarDia(relatorio,
    [{ id: "a", title: "Corrigir login", updated_at_ms: 1_200, provider: "claude" }, { id: "b", title: "Velha", updated_at_ms: 5, provider: null }] as never,
    [{ id: "t1", texto: "Subir versão", feita: true, feita_em: 3_000 }, { id: "t2", texto: "Antiga", feita: true }, { id: "t3", texto: "Aberta", feita: false }],
    desde);
  expect(dia.conversas.map((c) => c.titulo)).toEqual(["Corrigir login"]);
  expect(dia.tarefas).toEqual(["Subir versão"]);
  expect(dia.commits).toEqual([{ projeto: "omni", total: 2, ia: 1 }]);
  const texto = textoDoDia(dia, new Date(2026, 11, 30));
  expect(texto).toContain("- 2 commits (1 com IA)");
  expect(texto).toContain("- Subir versão");
  expect(texto).toContain("7 mensagens enviadas");
});
