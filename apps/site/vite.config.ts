import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // Set by the hosting upload to the path the site is mounted at.
  base: process.env.STATIC_HOSTING_BASE_PATH ?? "/",
  plugins: [react(), tailwindcss()],
});
