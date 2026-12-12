/* Copyright (c) JOSIDIA. Parchar source attribution. */
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { GuideProvider } from "./Guide";
createRoot(document.getElementById("planet-root")).render(
  <GuideProvider>
    <App />
  </GuideProvider>,
);
