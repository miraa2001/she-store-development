import React from "react";
import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App";
import "./components/redesign/font.css";
import "./styles.css";
import "./components/redesign/polish.css";
import { normalizeInterfaceUrl } from "./lib/previewRoute";

normalizeInterfaceUrl();

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </React.StrictMode>
);
