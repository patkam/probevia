import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app.js";
import "./i18n.js";
import "./styles.css";

const data = document.querySelector("#results")?.textContent ?? "";

createRoot(document.querySelector("#root") as HTMLElement).render(
  <StrictMode>
    <App results={JSON.parse(data)} />
  </StrictMode>,
);
