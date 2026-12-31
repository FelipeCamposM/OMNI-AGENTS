import { invoke } from "@tauri-apps/api/core";
import { dentroDoApp, peloEngine } from "../../lib/dentroDoApp";
import { request } from "../../mobile/api";
import type { NotaDaMemoria } from "./grafoDeNotas";

export interface FonteDeConhecimento {
  id: number;
  nome: string;
  caminho: string;
  tipo: string;
  tamanho: number;
  trechos: number;
  estado: "importando" | "pronto" | "erro";
  erro: string | null;
  criado_em_ms: number;
}

export interface ResultadoDeBusca {
  id: number;
  fonte: string;
  titulo: string;
  resumo: string;
}

const app = dentroDoApp;
export const listarFontes = () => app() ? invoke<FonteDeConhecimento[]>("rag_listar") : peloEngine<FonteDeConhecimento[]>("/conhecimento/fontes");
export const adicionarArquivos = (caminhos: string[]) => invoke<void>("rag_adicionar", { caminhos });
/** Web e celular: o arquivo vai para o PC (pasta do engine) e entra na base lá. */
export const enviarArquivo = (arquivo: File) => request(`/conhecimento/enviar?nome=${encodeURIComponent(arquivo.name)}`,
  { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: arquivo, signal: AbortSignal.timeout(300_000) });
export const removerFonte = (id: number) => app() ? invoke<void>("rag_remover", { id }) : peloEngine<void>("/conhecimento/remover", { id });
export const buscarConhecimento = (consulta: string) => app() ? invoke<ResultadoDeBusca[]>("rag_buscar", { consulta }) : peloEngine<ResultadoDeBusca[]>(`/conhecimento/buscar?q=${encodeURIComponent(consulta)}`);
export const claudeUsaABase = () => app() ? invoke<boolean>("rag_claude_ligado") : peloEngine<boolean>("/conhecimento/claude");
export const ligarBaseNoClaude = (ligado: boolean) => app() ? invoke<void>("rag_claude_ligar", { ligado }) : peloEngine<void>("/conhecimento/claude", { ligado });

export interface EstadoDaMemoria {
  ligada: boolean;
  notas: number;
}

export const estadoDaMemoria = () => app() ? invoke<EstadoDaMemoria>("rag_memoria_estado") : peloEngine<EstadoDaMemoria>("/conhecimento/memoria");
export const listarNotas = () => app() ? invoke<NotaDaMemoria[]>("rag_notas") : peloEngine<NotaDaMemoria[]>("/conhecimento/notas");
export const ligarMemoria = (ligada: boolean) => app() ? invoke<void>("rag_memoria_ligar", { ligada }) : peloEngine<void>("/conhecimento/memoria", { ligada });

export function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}
