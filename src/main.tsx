
  import { createRoot } from "react-dom/client";
  import App from "./app/App.tsx";
  import { registerAppServiceWorker } from "./registerSW.ts";
  import "./styles/index.css";

  console.info("RunCompare build", __APP_VERSION__);
  document.documentElement.classList.add("dark");
  document.body.classList.add("dark");
  registerAppServiceWorker();

  createRoot(document.getElementById("root")!).render(<App />);
  
