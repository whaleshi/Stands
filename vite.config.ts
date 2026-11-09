import { fileURLToPath } from "node:url";
import { readConfig } from "./src/config/runtime";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode, command, isPreview }) => {
  const env = loadEnv(mode, process.cwd(), "");
  readConfig(env);
  const apiTarget = env.API_PROXY_TARGET || "http://127.0.0.1:3001";
  const localIpfsProxy = command === "serve" && !isPreview && new URL(apiTarget).origin === "https://stands.social";
  return {
  server: { proxy: { "/api": {
    target: apiTarget, changeOrigin: true,
    configure(proxy) {
      if (!localIpfsProxy) return;
      proxy.on("proxyReq", (upstream, req) => {
        if (req.method !== "POST" || !["/api/ipfs/pin-file", "/api/ipfs/pin-metadata"].includes(req.url ?? "")) return;
        const host = req.headers.host ?? "";
        if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host) || req.headers.origin !== "http://" + host) return;
        upstream.setHeader("Origin", "https://stands.social");
        upstream.removeHeader("Cookie");
      });
    },
  } } },
  build: { rollupOptions: { input: [
    fileURLToPath(new URL("./index.html", import.meta.url)),
    fileURLToPath(new URL("./stan.html", import.meta.url)),
  ] } },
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
