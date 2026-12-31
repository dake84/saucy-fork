import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

// A hosting upload only sets VITE_CONVEX_URL; the HTTP routes live next to it.
const cloudUrl = process.env.VITE_CONVEX_URL;

// https://vite.dev/config/
export default defineConfig({
  // Set by the hosting upload to the path the app is mounted at, without the
  // final slash that the addresses of files and the login need.
  base: (process.env.STATIC_HOSTING_BASE_PATH ?? "/").replace(/\/?$/, "/"),
  define: cloudUrl
    ? {
        "import.meta.env.VITE_CONVEX_SITE_URL": JSON.stringify(
          cloudUrl.replace(/\.convex\.cloud$/, ".convex.site") + "/api",
        ),
      }
    : {},
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
