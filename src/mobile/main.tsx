import { createRoot } from "react-dom/client";
import { MobileApp } from "./MobileApp";
import "../index.css";
import "./pagina.css";
import "./mobile.css";
import "../estiloSuave.css";
import "@fontsource-variable/inter";
import "@fontsource-variable/sora";
import { estiloDoTema, temaGuardado } from "./tema";

// O estilo que o PC publicou por último, antes do 1º quadro (os ícones leem isto ao desenhar).
document.documentElement.dataset.estilo = estiloDoTema(temaGuardado());

createRoot(document.getElementById("root")!).render(<MobileApp />);
