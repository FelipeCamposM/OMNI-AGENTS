import { lazy, Suspense, useState } from "react";
import { Select } from "../components/ui/Select";
import type { Projects } from "./api";

// As mesmas telas do app do PC, pelas rotas do engine; só baixam quando abrem.
const RotinasView = lazy(() => import("../features/rotinas/RotinasView").then((m) => ({ default: m.RotinasView })));
const ConhecimentoView = lazy(() => import("../features/conhecimento/ConhecimentoView").then((m) => ({ default: m.ConhecimentoView })));
const FluxosView = lazy(() => import("../features/fluxos/FluxosView").then((m) => ({ default: m.FluxosView })));

export const PAGINAS_DO_APP = [
  { id: "fluxos", nome: "Fluxos", dica: "Fluxos de agentes: editar, rodar e acompanhar" },
  { id: "rotinas", nome: "Rotinas", dica: "O que roda sozinho, histórico e agendados" },
  { id: "conhecimento", nome: "Conhecimento", dica: "Memória e base de arquivos" },
] as const;

const CHAVE_PROJETO = "omni-fluxos-projeto";

export function PaginaDoApp({ pagina, projetos, fechar, aoAbrirConversa }: {
  pagina: (typeof PAGINAS_DO_APP)[number]["id"]; projetos: Projects["projects"]; fechar: () => void; aoAbrirConversa: () => void;
}) {
  const [projetoId, setProjetoId] = useState(() => localStorage.getItem(CHAVE_PROJETO) ?? "");
  const projeto = projetos.find((p) => p.id === projetoId) ?? null;
  return <div className={`m-pagina-app is-${pagina}`}>
    <Suspense fallback={<p className="m-vazio">Abrindo…</p>}>
      {pagina === "rotinas" ? <RotinasView onClose={fechar} />
        : pagina === "conhecimento" ? <ConhecimentoView onClose={fechar} />
        : <>
          <div className="m-pagina-projeto">
            <Select size="sm" value={projetoId} aria-label="Projeto dos fluxos" onChange={(id) => { setProjetoId(id); localStorage.setItem(CHAVE_PROJETO, id); }}
              options={[{ value: "", label: "Só os fluxos globais" }, ...projetos.map((p) => ({ value: p.id, label: p.name }))]} />
          </div>
          <FluxosView key={projeto?.id ?? "-"} projectId={projeto?.id ?? null} projectPath={projeto?.path ?? null} onAbrirSessao={aoAbrirConversa} onClose={fechar} />
        </>}
    </Suspense>
  </div>;
}
