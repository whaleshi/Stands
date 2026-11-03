import { readConfig } from "./src/integrations/config";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  readConfig(env);
  return {
  server: { proxy: { "/api": { target: env.API_PROXY_TARGET || "http://127.0.0.1:3001", changeOrigin: true } } },
  plugins: [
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
