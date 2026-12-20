import "./i18n";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./css/index.css";

const root = document.getElementById("root");
if (!root) throw new Error("root 要素がありません");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
