import { startMonitoring } from "@saucy-fork/backend/browserMonitoring";
import { ConvexReactClient } from "convex/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AccountProvider } from "./AccountProvider";
import App from "./App";
import { LoadError } from "./LoadError";
import "./index.css";

// The kitchen app is mounted at "/kitchen/"; without the slash the request lands here.
if (location.pathname === "/kitchen") {
  location.replace(`/kitchen/${location.search}`);
}

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);
const reporting = startMonitoring("site");
createRoot(document.getElementById("root")!, reporting).render(
  <StrictMode>
    <LoadError>
      <AccountProvider client={convex}>
        <App />
      </AccountProvider>
    </LoadError>
  </StrictMode>,
);
