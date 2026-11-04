import { readConfig } from "./src/config/runtime";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { handleBoxaDirectory } from "./server/boxa-directory";
import { handleRonspadDirectory } from "./server/ronspad-directory";
import { handleKleosDirectory, warmKleosDirectory } from "./server/kleos-directory";
import { handleHypePrice } from "./server/hype-price";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  readConfig(env);
  return {
  server: { proxy: { "/api": { target: env.API_PROXY_TARGET || "http://127.0.0.1:3001", changeOrigin: true } } },
  plugins: [
    {
      name: "stands-external-markets",
      configureServer(server) {
        server.httpServer?.once('close', warmKleosDirectory());
        server.middlewares.use((req, res, next) => {
          const url = new URL(req.url || "/", "http://localhost");
          void handleHypePrice(req, res, url)
            .then(handled => handled || handleBoxaDirectory(req, res, url))
            .then(handled => handled || handleRonspadDirectory(req, res, url))
            .then(handled => handled || handleKleosDirectory(req, res, url))
            .then(handled => { if (!handled) next(); }, next);
        });
      },
    },
    // Liveline 0.0.7 hard-codes its canvas and DOM label fonts and exposes no font option.
    // Keep its rendering behavior intact while using the locally bundled product typeface.
    {
      name: "stands-chart-typeface",
      enforce: "pre",
      transform(code, id) {
        if (!/node_modules\/liveline\/dist\/index\.(?:js|cjs)(?:\?|$)/.test(id)) return;
        return { code: code.replace(/"SF Mono", Menlo(?:, Monaco, "Cascadia Code")?, monospace/g, '"Manrope Variable", sans-serif'), map: null };
      },
    },
    react(),
  ],
  optimizeDeps: { exclude: ["liveline"] },
};
});
