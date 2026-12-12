import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { TooltipProvider } from "../../../dist/index.js";
import { DesignSystemPage } from "../../../dist/catalog/index.js";
import { SuggestionListFixture } from "./suggestion-list-fixture.js";

const root = document.querySelector("#root");
if (root === null) {
  throw new Error("The acceptance test root is missing");
}

function AcceptanceApp() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  return hash === "#/test/suggestion-list" ? <SuggestionListFixture /> : <DesignSystemPage />;
}

createRoot(root).render(
  <StrictMode>
    <TooltipProvider>
      <AcceptanceApp />
    </TooltipProvider>
  </StrictMode>,
);
