import { request } from "../mobile/api";

/** No app do PC (Tauri) os serviços usam os comandos dele; na web e no celular, as rotas do engine. */
export const dentroDoApp = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const peloEngine = <T>(caminho: string, corpo?: unknown, espera = 15_000) => request<T>(caminho, corpo === undefined
  ? { signal: AbortSignal.timeout(espera) }
  : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(espera) });

/** `?projeto=` com o caminho (o engine só aceita projeto publicado pelo PC). */
export const comProjeto = (caminho: string, projeto: string | null) => projeto ? `${caminho}?projeto=${encodeURIComponent(projeto)}` : caminho;
