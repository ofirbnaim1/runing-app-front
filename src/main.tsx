  // First: the coach's athlete preview frame swaps localStorage before any module reads it.
  import { isAthleteViewRealm } from "./app/preview/athleteViewRealm.ts";
  import { createRoot } from "react-dom/client";
  import App from "./app/App.tsx";
  import { appName } from "./app/brand.ts";
  import { registerAppServiceWorker } from "./registerSW.ts";
  import { applyDocumentLang } from "./app/i18n/i18n.ts";
  import "./styles/index.css";

  console.info(`${appName()} build`, __APP_VERSION__);
  document.title = appName();
  applyDocumentLang();
  document.documentElement.classList.add("dark");
  document.body.classList.add("dark");
  if (isAthleteViewRealm()) {
    void import("./app/components/share/screenCardsCapture.ts").then((module) => module.exposeScreenCards());
  } else {
    registerAppServiceWorker();
  }

  createRoot(document.getElementById("root")!).render(<App />);
  // Tells the boot guard in index.html that the app script ran; a later failed boot may heal again.
  (window as Window & { __rcBooted?: boolean }).__rcBooted = true;
  try { sessionStorage.removeItem("rc-boot-heal"); } catch { /* storage blocked */ }
  
