import { useEffect, useRef, useState } from "react";
import { chaveDeAtencao, request, type Conversation } from "./api";

/** O que avisar. Fica no aparelho (cada celular escolhe o seu); o PC não sabe disso. */
export interface PrefsDeAviso {
  ligadas: boolean;
  /** Agente parado pedindo aprovação. */
  aprovacao: boolean;
  /** Agente terminou o turno e espera a próxima mensagem. */
  terminou: boolean;
  vibrar: boolean;
  /** Avisa mesmo com a página na frente (sem isso, só com ela em segundo plano). */
  comAPaginaAberta: boolean;
}

const CHAVE = "omni-avisos";
export const PADRAO: PrefsDeAviso = { ligadas: false, aprovacao: true, terminou: true, vibrar: true, comAPaginaAberta: false };

export function lerPrefs(): PrefsDeAviso {
  try { return { ...PADRAO, ...JSON.parse(localStorage.getItem(CHAVE) ?? "{}") }; } catch { return PADRAO; }
}

export function gravarPrefs(prefs: PrefsDeAviso) {
  try { localStorage.setItem(CHAVE, JSON.stringify(prefs)); } catch { /* sem armazenamento: vale só agora */ }
  window.dispatchEvent(new Event(CHAVE));
}

export function usePrefsDeAviso(): [PrefsDeAviso, (mudanca: Partial<PrefsDeAviso>) => void] {
  const [prefs, setPrefs] = useState(lerPrefs);
  useEffect(() => {
    const reler = () => setPrefs(lerPrefs());
    window.addEventListener(CHAVE, reler);
    return () => window.removeEventListener(CHAVE, reler);
  }, []);
  return [prefs, (mudanca) => gravarPrefs({ ...lerPrefs(), ...mudanca })];
}

/** `inseguro`: o navegador só libera notificação em HTTPS — o modo "Seguro com HTTPS" do Acesso remoto. */
export type Suporte = "ok" | "inseguro" | "sem-suporte";
export function suporte(): Suporte {
  if (typeof window === "undefined" || !("Notification" in window)) return "sem-suporte";
  return window.isSecureContext ? "ok" : "inseguro";
}

export function permissao(): NotificationPermission | "indisponivel" {
  return suporte() === "ok" ? Notification.permission : "indisponivel";
}

let registro: Promise<ServiceWorkerRegistration | null> | null = null;
/** O service worker é o que deixa o Android mostrar o aviso e trazer a página de volta no toque. */
function trabalhador(): Promise<ServiceWorkerRegistration | null> {
  if (!registro) {
    registro = "serviceWorker" in navigator
      ? navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready).catch(() => null)
      : Promise.resolve(null);
  }
  return registro;
}

export async function pedirPermissao(): Promise<NotificationPermission | "indisponivel"> {
  if (suporte() !== "ok") return "indisponivel";
  const resposta = await Notification.requestPermission();
  if (resposta === "granted") void trabalhador();
  return resposta;
}

export async function notificar(titulo: string, corpo: string, opcoes: { tag: string; url: string; vibrar: boolean }) {
  if (permissao() !== "granted") return;
  const dados = { body: corpo, tag: opcoes.tag, icon: "/icon-192.png", badge: "/favicon.png", data: { url: opcoes.url },
    ...(opcoes.vibrar ? { vibrate: [120, 60, 120] } : {}) } as NotificationOptions;
  const sw = await trabalhador();
  // Android não aceita `new Notification` (só pelo service worker); o desktop aceita os dois.
  if (sw) { await sw.showNotification(titulo, dados); return; }
  try { new Notification(titulo, dados); } catch { /* navegador sem suporte fora do service worker */ }
}

const deBase64Url = (texto: string) => Uint8Array.from(atob(texto.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(texto.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const json = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Web Push dá neste aparelho? (iPhone: só com o OMNI na tela inicial.) */
export const pushSuportado = () => suporte() === "ok" && "serviceWorker" in navigator && "PushManager" in window;

/**
 * Assina o Web Push do PC: o aviso chega mesmo com a página fechada. Chave do PC mudou (engine
 * reinstalado), assina de novo. Manda junto o que este aparelho quer receber.
 */
export async function assinarPush(prefs: PrefsDeAviso, urlDaConversa: string): Promise<boolean> {
  if (!pushSuportado() || permissao() !== "granted") return false;
  const sw = await trabalhador();
  if (!sw?.pushManager) return false;
  const { chave } = await request<{ chave: string }>("/push/chave");
  const chaveDoPc = deBase64Url(chave);
  let assinatura = await sw.pushManager.getSubscription();
  const atual = assinatura?.options.applicationServerKey;
  if (assinatura && atual && new Uint8Array(atual).join() !== chaveDoPc.join()) { await assinatura.unsubscribe(); assinatura = null; }
  assinatura ??= await sw.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveDoPc });
  const { endpoint, keys } = assinatura.toJSON();
  await request("/push/assinar", json({ endpoint, keys, url_da_conversa: urlDaConversa, terminou: prefs.terminou, aprovacao: prefs.aprovacao }));
  return true;
}

export async function cancelarPush() {
  const sw = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  const assinatura = await sw?.pushManager?.getSubscription();
  if (!assinatura) return;
  await request("/push/cancelar", json({ endpoint: assinatura.endpoint })).catch(() => undefined);
  await assinatura.unsubscribe();
}

export async function testarPush() {
  const sw = await trabalhador();
  const assinatura = await sw?.pushManager?.getSubscription();
  if (!assinatura) throw new Error("Este aparelho ainda não assinou os avisos com a página fechada.");
  await request("/push/testar", json({ endpoint: assinatura.endpoint }));
}

/** Mantém a assinatura do push igual aos ajustes: ligou, assina; desligou, cancela. */
export function usePush(urlDaConversa: (id: string) => string): "ativo" | "indisponivel" | "desligado" | "erro" {
  const [prefs] = usePrefsDeAviso();
  const [estado, setEstado] = useState<"ativo" | "indisponivel" | "desligado" | "erro">("desligado");
  const modelo = urlDaConversa("__ID__");
  useEffect(() => {
    if (!pushSuportado()) { setEstado("indisponivel"); return; }
    if (!prefs.ligadas) { setEstado("desligado"); void cancelarPush().catch(() => undefined); return; }
    let vivo = true;
    void assinarPush(prefs, modelo).then((ok) => vivo && setEstado(ok ? "ativo" : "desligado")).catch((motivo) => { console.warn("[push]", motivo); if (vivo) setEstado("erro"); });
    return () => { vivo = false; };
  }, [prefs.ligadas, prefs.terminou, prefs.aprovacao, modelo]);
  return estado;
}

/** Avisos que ainda não foram mostrados: a primeira leitura só marca o que já estava lá. */
export function novosAvisos(lista: readonly Conversation[], vistos: Set<string>, primeira: boolean): Conversation[] {
  const novos = lista.filter((item) => !vistos.has(`${item.id}#${chaveDeAtencao(item)}`));
  for (const item of lista) vistos.add(`${item.id}#${chaveDeAtencao(item)}`);
  return primeira ? [] : novos;
}

/** Notificação do sistema quando uma conversa passa a precisar de você (aprovar ou responder). */
export function useNotificacoes(atencao: readonly Conversation[], carregado: boolean, url: (id: string) => string) {
  const [prefs] = usePrefsDeAviso();
  const vistos = useRef(new Set<string>());
  const primeira = useRef(true);
  useEffect(() => {
    if (!carregado) return;
    const novos = novosAvisos(atencao, vistos.current, primeira.current);
    primeira.current = false;
    if (!prefs.ligadas || novos.length === 0) return;
    if (!prefs.comAPaginaAberta && document.visibilityState === "visible" && document.hasFocus()) return;
    for (const conversa of novos) {
      const aprovar = Boolean(conversa.capabilities?.approve);
      if (aprovar ? !prefs.aprovacao : !prefs.terminou) continue;
      void notificar(aprovar ? "Aprovação pendente" : "Agente terminou", conversa.title,
        { tag: conversa.id, url: url(conversa.id), vibrar: prefs.vibrar });
    }
  }, [atencao, carregado, prefs, url]);
}
