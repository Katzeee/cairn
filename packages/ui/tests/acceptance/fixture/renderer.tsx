import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { TooltipProvider } from "../../../dist/index.js";
import { DesignSystemPage } from "../../../dist/catalog/index.js";

const root = document.querySelector("#root");
if (root === null) {
  throw new Error("The acceptance test root is missing");
}

createRoot(root).render(
  <StrictMode>
    <TooltipProvider>
      <DesignSystemPage />
    </TooltipProvider>
  </StrictMode>,
);
