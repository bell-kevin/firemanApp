import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // Relative addresses, so the built app works from any folder of a site.
  base: "./",
  plugins: [react()],
  build: { target: ["es2022", "safari16.4"] },
});
