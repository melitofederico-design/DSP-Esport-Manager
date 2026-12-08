import React from "react";
import ReactDOM from "react-dom/client";
import { AuthProvider } from "./lib/auth";
import { GameProvider } from "./lib/game";
import App from "./App";
// Caratteri inclusi nell'app (nessun collegamento esterno)
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/space-grotesk/600.css";
import "@fontsource/space-grotesk/700.css";
import "./tokens.css";
import "./styles.css";
import { applyTheme } from "./lib/theme";
import { startTranslator } from "./lib/i18n";
import { startDragScroll } from "./lib/dragScroll";

applyTheme();
startTranslator();
startDragScroll();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AuthProvider>
      <GameProvider>
        <App />
      </GameProvider>
    </AuthProvider>
  </React.StrictMode>
);
