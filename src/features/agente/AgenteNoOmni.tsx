import { useCallback, useEffect, useState } from "react";
import { Button, Card } from "../../components/ui";
import { CalendarIcon, ChatIcon, ListIcon } from "../../components/ui/PixelIcon";
import { request } from "../../mobile/api";
import type { AvisoDoAgente } from "../../mobile/AvisosDoAgente";
import { Titulo } from "../relatorios/RelatoriosIa";
import "./agente.css";

export interface Agendado {
  id: string; conversa: string; titulo: string; texto: string; quando_ms: number; criado_ms: number;
  estado: "agendado" | "enviado" | "falhou" | "cancelado"; erro?: string | null; enviado_ms?: number | null;
}
export interface Registro { em_ms: number; ferramenta: string; ok: boolean; detalhe: string; pasta?: string | null }

/** Nome que a pessoa entende para cada ferramenta do MCP do OMNI. */
export const NOMES_DAS_FERRAMENTAS: Record<string, string> = {
  buscar_conhecimento: "Buscou no conhecimento", ler_trecho: "Leu um trecho", criar_tarefa: "Criou tarefa",
  buscar_memoria: "Buscou na memória", buscar_no_historico: "Buscou no histórico", ler_conversa: "Leu conversa", listar_conversas: "Listou conversas",
  formato_de_fluxo: "Leu o formato de fluxo", listar_fluxos: "Listou fluxos", ler_fluxo: "Leu fluxo", criar_fluxo: "Criou fluxo",
  listar_projetos: "Listou projetos", rodar_fluxo: "Rodou fluxo", listar_execucoes: "Listou execuções", ver_execucao: "Viu execução", controlar_execucao: "Controlou execução",
  avisar_no_celular: "Avisou no celular", perguntar_no_celular: "Perguntou no celular", esperar_resposta_do_celular: "Esperou resposta do celular",
  agendar: "Agendou mensagem", listar_agendados: "Listou agendados", cancelar_agendado: "Cancelou agendado",
  criar_roadmap: "Criou roadmap", criar_flashcards: "Criou flashcards",
};

const ROTULO_DO_ESTADO: Record<Agendado["estado"], string> = { agendado: "Agendado", enviado: "Enviado", falhou: "Falhou", cancelado: "Cancelado" };
const quando = (ms: number) => new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const pasta = (caminho?: string | null) => caminho?.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";

/**
 * Configurações → Agente no OMNI: o que o agente fez pelo MCP do OMNI (linha do tempo), as
 * mensagens que ele agendou (com Cancelar) e os avisos e perguntas que mandou para o celular.
 */
export function AgenteNoOmni() {
  const [agendados, setAgendados] = useState<Agendado[] | null>(null);
  const [avisos, setAvisos] = useState<AvisoDoAgente[]>([]);
  const [registro, setRegistro] = useState<Registro[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  const ler = useCallback(async () => {
    const [a, v, r] = await Promise.allSettled([
      request<Agendado[]>("/agente/agendados"), request<AvisoDoAgente[]>("/agente/avisos"), request<Registro[]>("/agente/registro"),
    ]);
    setAgendados(a.status === "fulfilled" ? a.value : []);
    if (v.status === "fulfilled") setAvisos(v.value);
    if (r.status === "fulfilled") setRegistro(r.value);
  }, []);

  useEffect(() => {
    void ler();
    const timer = window.setInterval(() => void ler(), 10_000);
    return () => window.clearInterval(timer);
  }, [ler]);

  async function cancelar(id: string) {
    try { setErro(null); await request(`/agente/agendados/${encodeURIComponent(id)}/cancelar`, { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } }); await ler(); }
    catch (motivo) { setErro(motivo instanceof Error ? motivo.message : String(motivo)); }
  }

  const futuros = (agendados ?? []).filter((a) => a.estado === "agendado").sort((x, y) => x.quando_ms - y.quando_ms);
  const passados = (agendados ?? []).filter((a) => a.estado !== "agendado").slice(0, 10);

  return (
    <div className="settings-grade">
      <Card title={<Titulo icone={CalendarIcon}>Mensagens agendadas</Titulo>}>
        <p className="text-xs text-text-secondary">
          Na hora marcada, o OMNI manda a mensagem na conversa que agendou, mesmo com a janela fechada. Peça ao agente, por
          exemplo: “amanhã às 8h rode os testes e me avise no celular”.
        </p>
        {erro && <p role="alert" className="text-xs text-danger">{erro}</p>}
        {agendados === null ? <p className="text-xs text-text-muted">Lendo…</p> : futuros.length + passados.length === 0
          ? <p className="text-xs text-text-muted">Nada agendado.</p>
          : (
            <ul className="ag-lista" aria-label="Mensagens agendadas">
              {[...futuros, ...passados].map((a) => (
                <li key={a.id} className="ag-item" data-estado={a.estado}>
                  <div className="ag-item-topo">
                    <b>{quando(a.quando_ms)}</b>
                    <span className="ag-selo">{ROTULO_DO_ESTADO[a.estado]}</span>
                    {a.titulo && <span className="ag-sub">{a.titulo}</span>}
                    {a.estado === "agendado" && <Button size="sm" variant="ghost" className="ag-acao" onClick={() => void cancelar(a.id)}>Cancelar</Button>}
                  </div>
                  <p className="ag-texto">{a.texto}</p>
                  {a.erro && <p className="ag-erro">{a.erro}</p>}
                </li>
              ))}
            </ul>
          )}
      </Card>

      <Card title={<Titulo icone={ChatIcon}>Avisos e perguntas no celular</Titulo>}>
        <p className="text-xs text-text-secondary">O que o agente mandou para o celular e a web, e o que você respondeu.</p>
        {avisos.length === 0 ? <p className="text-xs text-text-muted">Nenhum aviso ainda.</p> : (
          <ul className="ag-lista" aria-label="Avisos e perguntas">
            {avisos.slice(0, 20).map((a) => (
              <li key={a.id} className="ag-item">
                <div className="ag-item-topo">
                  <b>{quando(a.criado_ms)}</b>
                  <span className="ag-selo">{a.tipo === "pergunta" ? "Pergunta" : "Aviso"}</span>
                  {a.origem && <span className="ag-sub">{a.origem}</span>}
                </div>
                <p className="ag-texto">{a.texto}</p>
                {a.tipo === "pergunta" && <p className="ag-sub">{a.resposta ? `Resposta: ${a.resposta}` : "Esperando resposta"}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={<Titulo icone={ListIcon}>O que o agente fez no OMNI</Titulo>} className="settings-largo">
        <p className="text-xs text-text-secondary">Cada ferramenta do OMNI que um agente chamou, da mais recente para a mais antiga.</p>
        {registro.length === 0 ? <p className="text-xs text-text-muted">Nenhuma chamada ainda.</p> : (
          <ol className="ag-linha" aria-label="Linha do tempo do agente">
            {registro.map((r, i) => (
              <li key={`${r.em_ms}-${i}`} className="ag-linha-item" data-ok={r.ok}>
                <span className="ag-linha-hora">{quando(r.em_ms)}</span>
                <span className="ag-linha-nome">{NOMES_DAS_FERRAMENTAS[r.ferramenta] ?? r.ferramenta}{r.ok ? "" : " · falhou"}</span>
                {r.pasta && <span className="ag-sub">{pasta(r.pasta)}</span>}
                <span className="ag-linha-detalhe" title={r.detalhe}>{r.detalhe}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}
