import { readConfig } from "./src/config/runtime";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { handleBoxaDirectory } from "./server/boxa-directory";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  readConfig(env);
  return {
  server: { proxy: { "/api": { target: env.API_PROXY_TARGET || "http://127.0.0.1:3001", changeOrigin: true } } },
  plugins: [
    {
      name: "stands-boxa-directory",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          void handleBoxaDirectory(req, res, new URL(req.url || "/", "http://localhost"))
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
