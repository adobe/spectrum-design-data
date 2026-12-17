// Copyright 2026 Adobe. All rights reserved.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@adobe/spectrum-wc/swc.css";
import "@adobe/spectrum-wc/global-elements.css";
import "@adobe/spectrum-wc/global-link.css";
import "@adobe/spectrum-wc/typography.css";
import "./base.css";
import "./scrollFade.css";
import App from "./App";
import { installFocusModality } from "./focusModality";

installFocusModality();

const root = document.getElementById("root");
if (!root) throw new Error("The app root element is missing.");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
