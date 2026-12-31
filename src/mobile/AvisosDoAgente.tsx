import { useEffect, useRef, useState } from "react";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { request } from "./api";
import { notificar, usePrefsDeAviso } from "./notificacoes";

export interface AvisoDoAgente {
  id: string;
  tipo: "aviso" | "pergunta";
  texto: string;
  opcoes: string[];
  criado_ms: number;
  origem?: string | null;
  resposta?: string | null;
}

/** Só o que ainda espera você: pergunta sem resposta e aviso não dispensado. */
export const pendentes = (lista: AvisoDoAgente[]) =>
  Array.isArray(lista) ? lista.filter((a) => (a.tipo === "aviso" || a.tipo === "pergunta") && typeof a.texto === "string" && !a.resposta) : [];

/**
 * Avisos e perguntas que o agente mandou pelo MCP (`avisar_no_celular`, `perguntar_no_celular`).
 * Fica em "Precisa de você" da web e do celular; a resposta volta para o agente, que está esperando.
 * Aviso novo notifica o aparelho com as mesmas preferências dos outros avisos.
 */
export function AvisosDoAgente({ aoMudar }: { aoMudar?: (quantos: number) => void }) {
  const [lista, setLista] = useState<AvisoDoAgente[]>([]);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [escritas, setEscritas] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<{ id: string; texto: string } | null>(null);
  const [prefs] = usePrefsDeAviso();
  const vistos = useRef<Set<string> | null>(null);

  useEffect(() => {
    let vivo = true;
    async function ler() {
      try {
        const todos = pendentes(await request<AvisoDoAgente[]>("/agente/avisos"));
        if (vivo) setLista(todos);
      } catch { /* engine antigo ou fora do ar: a lista de conversas já avisa */ }
    }
    void ler();
    const timer = window.setInterval(() => void ler(), 5000);
    return () => { vivo = false; window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    const primeira = vistos.current === null;
    const conhecidos = vistos.current ?? new Set<string>();
    const novos = lista.filter((a) => !conhecidos.has(a.id));
    for (const a of lista) conhecidos.add(a.id);
    vistos.current = conhecidos;
    if (primeira || !prefs.ligadas || novos.length === 0) return;
    if (!prefs.comAPaginaAberta && document.visibilityState === "visible" && document.hasFocus()) return;
    for (const a of novos) {
      void notificar(a.tipo === "pergunta" ? "O agente quer saber" : "Aviso do agente", a.texto, { tag: a.id, url: location.href, vibrar: prefs.vibrar });
    }
  }, [lista, prefs]);

  async function responder(a: AvisoDoAgente, resposta: string) {
    setEnviando(a.id); setErro(null);
    try {
      await request(`/agente/avisos/${encodeURIComponent(a.id)}/responder`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resposta }),
      });
      setLista((atual) => atual.filter((x) => x.id !== a.id));
    } catch (motivo) { setErro({ id: a.id, texto: motivo instanceof Error ? motivo.message : String(motivo) }); }
    finally { setEnviando(null); }
  }

  useEffect(() => { aoMudar?.(lista.length); }, [lista.length, aoMudar]);

  if (lista.length === 0) return null;
  return (
    <ul className="aprov-fluxo" aria-label="Avisos e perguntas do agente">
      {lista.map((a) => {
        const escrita = escritas[a.id] ?? "";
        return (
          <li key={a.id} className="aprov-fluxo-item glass" data-tipo={a.tipo}>
            <span className="aprov-fluxo-rotulo">{a.tipo === "pergunta" ? "Pergunta do agente" : "Aviso do agente"}{a.origem ? ` · ${a.origem}` : ""}</span>
            <b className="aprov-fluxo-pergunta">{a.texto}</b>
            {erro?.id === a.id && <p role="alert" className="text-xs text-danger">{erro.texto}</p>}
            {a.tipo === "pergunta" ? (
              <>
                {a.opcoes.length > 0 && (
                  <div className="aprov-fluxo-acoes aviso-opcoes">
                    {a.opcoes.map((opcao) => (
                      <Button key={opcao} size="sm" variant="ghost" disabled={enviando !== null} onClick={() => void responder(a, opcao)}>{opcao}</Button>
                    ))}
                  </div>
                )}
                <form className="aviso-resposta" onSubmit={(evento) => { evento.preventDefault(); if (escrita.trim()) void responder(a, escrita.trim()); }}>
                  <Input value={escrita} maxLength={2000} placeholder={a.opcoes.length ? "Ou escreva outra resposta" : "Sua resposta"}
                    aria-label="Resposta para o agente" onChange={(evento) => setEscritas((atual) => ({ ...atual, [a.id]: evento.target.value }))} />
                  <Button size="sm" variant="primary" type="submit" disabled={enviando !== null || !escrita.trim()}>
                    {enviando === a.id ? "Enviando…" : "Responder"}
                  </Button>
                </form>
              </>
            ) : (
              <div className="aprov-fluxo-acoes">
                <Button size="sm" variant="primary" disabled={enviando !== null} onClick={() => void responder(a, "ok")}>{enviando === a.id ? "…" : "Ok"}</Button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
