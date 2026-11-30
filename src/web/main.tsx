import { createRoot } from "react-dom/client";
import { WebApp } from "./WebApp";
import "../index.css";
import "../mobile/pagina.css";
import "../mobile/mobile.css";
import "./web.css";
import "../estiloSuave.css";
import "@fontsource-variable/inter";
import "@fontsource-variable/sora";
import { estiloDoTema, temaGuardado } from "../mobile/tema";

// O estilo que o PC publicou por último, antes do 1º quadro (os ícones leem isto ao desenhar).
document.documentElement.dataset.estilo = estiloDoTema(temaGuardado());

createRoot(document.getElementById("root")!).render(<WebApp />);
