import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";
import { ErrorBoundary } from "./components/ErrorBoundary/ErrorBoundary.jsx";
import { ThemeProvider } from "./shared/theme/ThemeProvider.jsx";
import { aplicarTema, temaInicialDelEntorno } from "./shared/theme/tema.js";
import { iniciarActualizacionSw } from "./shared/pwa/actualizacion-sw.js";
import "./styles/tokens.css";
import "./styles/global.css";

// Punto de entrada del cliente: monta la aplicación dentro de #root.
// Los design tokens se cargan antes que los estilos globales y el tema se
// aplica antes del primer render para evitar un destello con el tema opuesto.
const temaInicial = temaInicialDelEntorno();
aplicarTema(temaInicial);

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <ThemeProvider temaInicial={temaInicial}>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </ThemeProvider>
  </StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void iniciarActualizacionSw();
  });
}
