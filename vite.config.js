import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Writes sw.js, which lists every file of the build for use with no signal.
function offlineCopy() {
  return {
    name: "offline-copy",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const hash = createHash("sha256");
      const files = [];
      const add = (name, content) => {
        files.push(name);
        hash.update(name).update(content);
      };
      for (const name of Object.keys(bundle).sort()) add(name, bundle[name].code ?? bundle[name].source);
      for (const name of readdirSync("public").sort()) add(name, readFileSync(`public/${name}`));
      if (!files.includes("index.html")) this.error("index.html is missing from the offline copy");
      const worker = readFileSync("src/offline/worker.js", "utf8");
      hash.update(worker);
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: worker
          .replace("__VERSION__", hash.digest("hex").slice(0, 12))
          .replace('["__FILES__"]', JSON.stringify(files.map((f) => `./${f}`))),
      });
    },
  };
}

export default defineConfig({
  // Relative addresses, so the built app works from any folder of a site.
  base: "./",
  plugins: [react(), offlineCopy()],
  build: { target: ["es2022", "safari16.4"] },
});
