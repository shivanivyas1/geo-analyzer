import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./index.css";
import { python } from "./python";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Start Python only after the first paint, so the start screen never waits for it.
requestAnimationFrame(() => setTimeout(() => python.start(), 0));
