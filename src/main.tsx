import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles/tokens.css";
import "./styles/global.css";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Even without a key, since one may have been there before.
if (import.meta.env.DEV)
  import("./storage/company").then(({ forgetCompanyOnClear }) => forgetCompanyOnClear());
