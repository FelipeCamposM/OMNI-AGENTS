import { useEffect, useMemo, useState } from "react";
import { Button, Card } from "../../components/ui";
import { CalendarIcon, CopyIcon } from "../../components/ui/PixelIcon";
import { request, type Conversation } from "../../mobile/api";
import type { Todo } from "../todo/TodoList";
import { Titulo, type RelatorioIa } from "./RelatoriosIa";
import "./relatorioDoDia.css";

const pasta = (caminho: string) => caminho.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || caminho;
const inicioDeHoje = (agora = new Date()) => new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime();

export interface DadosDoDia {
  conversas: { titulo: string; provider: string | null }[];
  tarefas: string[];
  commits: { projeto: string; total: number; ia: number }[];
  prompts: number;
  tokens: number;
}

/** Junta o que aconteceu hoje: conversas mexidas, tarefas concluídas, commits e uso. */
export function juntarDia(relatorio: RelatorioIa | null, conversas: Conversation[], tarefas: Todo[], desde: number): DadosDoDia {
  const hoje = relatorio?.uso.dias[relatorio.uso.dias.length - 1];
  const commits = (relatorio?.commits ?? []).map((p) => {
    const deHoje = p.commits.filter((c) => c.em_ms >= desde);
    return { projeto: pasta(p.caminho), total: deHoje.length, ia: deHoje.filter((c) => c.ia).length };
  }).filter((p) => p.total > 0).sort((a, b) => b.total - a.total);
  return {
    conversas: conversas.filter((c) => (c.updated_at_ms ?? 0) >= desde).map((c) => ({ titulo: c.title, provider: c.provider })),
    tarefas: tarefas.filter((t) => t.feita && (t.feita_em ?? 0) >= desde).map((t) => t.texto),
    commits, prompts: hoje?.prompts ?? 0, tokens: hoje?.tokens ?? 0,
  };
}

/** O relatório em Markdown, pronto para colar num chat, e-mail ou daily. */
export function textoDoDia(dia: DadosDoDia, data: Date): string {
  const linhas = [`## Relatório de ${data.toLocaleDateString("pt-BR")}`, ""];
  const totalCommits = dia.commits.reduce((s, c) => s + c.total, 0);
  linhas.push(`- ${dia.conversas.length} conversas com agentes, ${dia.prompts} mensagens enviadas`);
  linhas.push(`- ${totalCommits} commits${totalCommits ? ` (${dia.commits.reduce((s, c) => s + c.ia, 0)} com IA)` : ""}`);
  linhas.push(`- ${dia.tarefas.length} tarefas concluídas`);
  if (dia.tarefas.length) linhas.push("", "### Tarefas concluídas", ...dia.tarefas.map((t) => `- ${t}`));
  if (dia.commits.length) linhas.push("", "### Commits por projeto", ...dia.commits.map((c) => `- ${c.projeto}: ${c.total}${c.ia ? ` (${c.ia} com IA)` : ""}`));
  if (dia.conversas.length) linhas.push("", "### Conversas", ...dia.conversas.map((c) => `- ${c.titulo}${c.provider ? ` (${c.provider})` : ""}`));
  return linhas.join("\n");
}

/** Configurações → Relatórios → Hoje. Sai do histórico de conversas, das tarefas e do git. */
export function RelatorioDoDia({ relatorio }: { relatorio: RelatorioIa | null }) {
  const [conversas, setConversas] = useState<Conversation[]>([]);
  const [tarefas, setTarefas] = useState<Todo[]>([]);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    void request<Conversation[]>("/conversas").then(setConversas).catch(() => undefined);
    void request<Todo[]>("/tarefas").then(setTarefas).catch(() => undefined);
  }, [relatorio]);

  const dia = useMemo(() => juntarDia(relatorio, conversas, tarefas, inicioDeHoje()), [relatorio, conversas, tarefas]);
  const totalCommits = dia.commits.reduce((s, c) => s + c.total, 0);

  async function copiar() {
    await navigator.clipboard.writeText(textoDoDia(dia, new Date()));
    setCopiado(true);
    window.setTimeout(() => setCopiado(false), 1500);
  }

  return (
    <Card title={<Titulo icone={CalendarIcon}>Hoje</Titulo>} className="settings-largo"
      aside={<Button size="sm" variant="ghost" onClick={() => void copiar()}><CopyIcon aria-hidden className="h-3.5 w-3.5" />{copiado ? "Copiado" : "Copiar relatório"}</Button>}>
      <p className="text-sm">
        <b>{dia.conversas.length}</b> conversas · <b>{dia.prompts}</b> mensagens · <b>{totalCommits}</b> commits · <b>{dia.tarefas.length}</b> tarefas concluídas
      </p>
      <div className="rel-dia">
        <section aria-label="Tarefas concluídas hoje">
          <h4 className="rel-dia-titulo">Tarefas concluídas</h4>
          {dia.tarefas.length ? <ul>{dia.tarefas.map((t, i) => <li key={i}>{t}</li>)}</ul> : <p className="text-xs text-text-muted">Nenhuma ainda.</p>}
        </section>
        <section aria-label="Commits de hoje">
          <h4 className="rel-dia-titulo">Commits</h4>
          {dia.commits.length ? <ul>{dia.commits.map((c) => <li key={c.projeto}>{c.projeto}: {c.total}{c.ia ? ` (${c.ia} com IA)` : ""}</li>)}</ul>
            : <p className="text-xs text-text-muted">{relatorio ? "Nenhum hoje." : "Lendo…"}</p>}
        </section>
        <section aria-label="Conversas de hoje">
          <h4 className="rel-dia-titulo">Conversas</h4>
          {dia.conversas.length ? <ul>{dia.conversas.slice(0, 12).map((c, i) => <li key={i}>{c.titulo}</li>)}</ul> : <p className="text-xs text-text-muted">Nenhuma hoje.</p>}
          {dia.conversas.length > 12 && <p className="text-xs text-text-muted">e mais {dia.conversas.length - 12}</p>}
        </section>
      </div>
    </Card>
  );
}
