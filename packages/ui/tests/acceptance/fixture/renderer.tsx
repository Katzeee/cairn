import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { TooltipProvider } from "../../../dist/index.js";
import { DesignSystemPage } from "../../../dist/catalog/index.js";
import { SuggestionListFixture } from "./suggestion-list-fixture.js";
import { WindowChromeFixture } from "./window-chrome-fixture.js";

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
  if (hash === "#/test/suggestion-list") return <SuggestionListFixture />;
  if (hash === "#/test/window-chrome/tauri-shell") return <WindowChromeFixture host="tauri" surface="shell" />;
  if (hash === "#/test/window-chrome/electron-shell") return <WindowChromeFixture host="electron" surface="shell" />;
  if (hash === "#/test/window-chrome/tauri-title-bar") return <WindowChromeFixture host="tauri" surface="title-bar" />;
  if (hash === "#/test/window-chrome/electron-title-bar") {
    return <WindowChromeFixture host="electron" surface="title-bar" />;
  }
  return <DesignSystemPage />;
}

createRoot(root).render(
  <StrictMode>
    <TooltipProvider>
      <AcceptanceApp />
    </TooltipProvider>
  </StrictMode>,
);
