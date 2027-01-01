import { startMonitoring } from "@saucy-fork/backend/browserMonitoring";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import "./index.css";
import { AccountGate } from "./AccountGate.tsx";
import App from "./App.tsx";
import { Login } from "./Login.tsx";

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);
const reporting = startMonitoring("kitchen");
createRoot(document.getElementById("root")!, reporting).render(
  <StrictMode>
    <ConvexProvider client={convex}>
      <Login>
        <AccountGate>
          <App />
        </AccountGate>
      </Login>
    </ConvexProvider>
  </StrictMode>,
);
