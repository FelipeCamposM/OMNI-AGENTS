import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import "./index.css";
// Fontes do estilo suave (as mesmas do AdPilot), embutidas: o app não busca nada na rede para isso.
import "@fontsource-variable/inter";
import "@fontsource-variable/sora";
import "./estiloSuave.css";
import { loadSettings } from "./services/settingsService";
import { invoke } from "@tauri-apps/api/core";
import { usarAbrirArquivo, usarBuscadorDeIcone, usarTransporte } from "./mobile/api";
import { EVENTO_ABRIR_ARQUIVO } from "./mobile/anexos";
import { transporteDoEngine } from "./features/conversa/transporteDoEngine";

// A visão Conversa das abas de agente usa o chat da web; aqui ele fala com o engine pelo protocolo
// local em vez de HTTP.
usarTransporte(transporteDoEngine);
// E no PC o arquivo citado pelo agente abre num painel (o `App` escuta o evento).
// O `App` responde: abriu ou o motivo de não abrir (arquivo que não existe).
usarAbrirArquivo((caminho) => new Promise<void>((ok, falha) => {
  window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_ARQUIVO, { detail: { caminho, ok, falha } }));
}));

// Ícone da ferramenta chamada na conversa: o PC busca na rede e salva para a web/celular também.
usarBuscadorDeIcone(async (chave) => (await invoke<string | null>("icone_da_ferramenta", { chave })) ?? null);

// Janela fora de foco: as animações pausam (`index.css`, `data-foco`). Animação de sombra/brilho
// repinta a cada quadro, e embaixo da lateral de vidro isso recalcula o desfoque — era ~14% de CPU.
const marcarFoco = () => { document.documentElement.dataset.foco = document.hasFocus() ? "dentro" : "fora"; };
window.addEventListener("focus", marcarFoco);
window.addEventListener("blur", marcarFoco);
marcarFoco();

// Antes do primeiro quadro: trocar o estilo recarrega a janela, e sem isto ela piscaria em pixel.
document.documentElement.dataset.estilo = loadSettings().estilo;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
