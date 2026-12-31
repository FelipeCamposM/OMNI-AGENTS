import { useEffect, useRef } from "react";
import { listarExecucoes, novidades, type StatusDaExecucao } from "../features/rotinas/rotinas";
import { notificar, usePrefsDeAviso } from "./notificacoes";

/**
 * Avisa quando uma rotina começa e quando termina (ou falha). Serve ao PC (notificação do Windows)
 * e à web/celular (`notificar` do service worker): cada um lê o histórico a cada 10 s e compara com
 * a leitura anterior. A primeira leitura é só a base: o que já tinha acontecido não vira aviso.
 */
export function useAvisosDeRotinas(avisar: (titulo: string, corpo: string, tag: string) => void, ligado = true) {
  const antes = useRef<Map<string, StatusDaExecucao> | null>(null);
  const aviso = useRef(avisar);
  aviso.current = avisar;

  useEffect(() => {
    if (!ligado) return;
    let vivo = true;
    async function ler() {
      try {
        const lida = await listarExecucoes();
        const lista = Array.isArray(lida) ? lida.filter((e) => typeof e?.status === "string" && typeof e?.id === "string") : [];
        if (!vivo) return;
        for (const n of novidades(antes.current, lista)) aviso.current(n.titulo, n.corpo, n.tag);
        antes.current = new Map(lista.map((e) => [e.id, e.status]));
      } catch { /* engine antigo ou fora do ar */ }
    }
    void ler();
    const timer = window.setInterval(() => void ler(), 10_000);
    return () => { vivo = false; window.clearInterval(timer); };
  }, [ligado]);
}

/** Web e celular: notifica o aparelho com as preferências de aviso dele (Ajustes → Avisos). */
export function useAvisosDeRotinasNoAparelho() {
  const [prefs] = usePrefsDeAviso();
  useAvisosDeRotinas((titulo, corpo, tag) => void notificar(titulo, corpo, { tag, url: location.href, vibrar: prefs.vibrar }), prefs.ligadas);
}

/** Notificação do Windows pelo app do PC (fora do Tauri, nada). */
export async function notificarNoPc(titulo: string, corpo: string) {
  if (!("__TAURI_INTERNALS__" in window)) return;
  try {
    const { isPermissionGranted, requestPermission, sendNotification } = await import("@tauri-apps/plugin-notification");
    if (await isPermissionGranted() || (await requestPermission()) === "granted") sendNotification({ title: titulo, body: corpo });
  } catch (motivo) { console.warn("[rotinas] notificação falhou", motivo); }
}
