import { afterEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const request = vi.fn();
vi.mock("../mobile/api", () => ({ request: (...args: unknown[]) => request(...args) }));
vi.mock("../features/agentes/agentesService", () => ({ listarAgentes: async () => [{ name: "dev" }, { name: "revisor" }] }));
vi.mock("../features/fluxos/fluxosService", () => ({ listarFluxos: async () => [], abrirConversaDoNo: vi.fn() }));
const { novaRotina, novidades, proximasVezes, resumoDoQuando } = await import("../features/rotinas/rotinas");
const { RotinasView } = await import("../features/rotinas/RotinasView");

afterEach(() => request.mockReset());

it("próximas vezes seguem dias da semana, horários e o limite de execuções", () => {
  const r = novaRotina();
  r.quando = { ...r.quando, frequencia: "semanal", dias_semana: [1, 2], horarios: ["18:00", "09:00"], max_execucoes: 3 };
  const segunda = new Date(2027, 0, 4, 10, 0).getTime(); // segunda 10h
  expect(proximasVezes(r, segunda, 5).map((ms) => new Date(ms).toString().slice(0, 21))).toEqual([
    new Date(2027, 0, 4, 18, 0).toString().slice(0, 21), new Date(2027, 0, 5, 9, 0).toString().slice(0, 21), new Date(2027, 0, 5, 18, 0).toString().slice(0, 21),
  ]);
  expect(resumoDoQuando(r.quando)).toBe("Seg, ter · 09:00 e 18:00 · 3 vezes");
});

it("aviso de começo e de fim só no que mudou desde a última leitura", () => {
  const base = { rotina_id: "r", nome: "Testes", cor: "", icone: "", tipo: "comando" as const, inicio_ms: 1, fim_ms: null, execucao: null, conversa: null, resumo: "", erro: null, manual: false, avisar_inicio: true, avisar_fim: true };
  expect(novidades(null, [{ ...base, id: "a", status: "rodando" }])).toEqual([]);
  const antes = new Map([["a", "rodando" as const]]);
  const avisos = novidades(antes, [{ ...base, id: "a", status: "concluido", resumo: "12 passaram" }, { ...base, id: "b", status: "rodando" }]);
  expect(avisos.map((a) => a.titulo)).toEqual(["Rotina concluída: Testes", "Rotina iniciada: Testes"]);
  expect(avisos[0].corpo).toBe("12 passaram");
});

it("tela vazia oferece modelos; o modelo abre o editor e cria a rotina", async () => {
  const salvas: unknown[] = [];
  request.mockImplementation(async (path: string, init?: { body?: string }) => {
    if (path === "/rotinas" && init?.body) { salvas.push(JSON.parse(init.body)); return JSON.parse(init.body); }
    if (path === "/projetos") return { projects: [{ id: "p1", name: "omni", path: "D:/omni" }] };
    return [];
  });
  render(<RotinasView onClose={() => undefined} />);
  await userEvent.click(await screen.findByRole("button", { name: /Testes toda noite/ }));
  expect(screen.getByRole("textbox", { name: "Nome da rotina" })).toHaveValue("Testes toda noite");
  expect(screen.getByText(/Todo dia · 22:00/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Criar rotina" }));
  expect(salvas[0]).toMatchObject({ nome: "Testes toda noite", acao: { tipo: "comando", texto: "npm test" }, quando: { frequencia: "diaria", horarios: ["22:00"] } });
});
