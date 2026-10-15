  import { createRoot } from "react-dom/client";
  import App from "./app/App.tsx";
  import { APP_NAME } from "./app/brand.ts";
  import { registerAppServiceWorker } from "./registerSW.ts";
  import { applyDocumentLang } from "./app/i18n/i18n.ts";
  import "./styles/index.css";

  console.info(`${APP_NAME} build`, __APP_VERSION__);
  applyDocumentLang();
  document.documentElement.classList.add("dark");
  document.body.classList.add("dark");
  registerAppServiceWorker();

  createRoot(document.getElementById("root")!).render(<App />);
  
