/**
 * Point d'entrée React du launcher.
 */
import React from "react";
import ReactDOM from "react-dom/client";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { App } from "./app/App";
import { Splash } from "./app/components/Splash";


import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";

import "./styles.css";
import "./i18n";

// shortcut: échelle fixe ; en faire un réglage si un petit écran la trouve trop grosse.
if (isTauri()) getCurrentWebview().setZoom(1.25).catch(console.error);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {location.hash === "#splash" ? <Splash /> : <App />}
  </React.StrictMode>,
);
