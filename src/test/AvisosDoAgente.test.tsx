import { afterEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const request = vi.fn();
vi.mock("../mobile/api", () => ({ request: (...args: unknown[]) => request(...args) }));
const { AvisosDoAgente } = await import("../mobile/AvisosDoAgente");

afterEach(() => request.mockReset());

it("pergunta do agente aparece com as opções, e tocar numa manda a resposta; respondidas somem", async () => {
  request.mockImplementation(async (path: string) => {
    if (path === "/agente/avisos") return [
      { id: "p1", tipo: "pergunta", texto: "Subo a versão?", opcoes: ["Sim", "Não"], criado_ms: 1, origem: "Release" },
      { id: "v1", tipo: "aviso", texto: "Já respondido", opcoes: [], criado_ms: 0, resposta: "ok" },
    ];
    return { ok: true };
  });
  render(<AvisosDoAgente />);
  expect(await screen.findByText("Subo a versão?")).toBeInTheDocument();
  expect(screen.getByText(/Pergunta do agente · Release/)).toBeInTheDocument();
  expect(screen.queryByText("Já respondido")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Sim" }));
  expect(request).toHaveBeenCalledWith("/agente/avisos/p1/responder", expect.objectContaining({ method: "POST", body: JSON.stringify({ resposta: "Sim" }) }));
  expect(screen.queryByText("Subo a versão?")).not.toBeInTheDocument();
});
