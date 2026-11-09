import type { NextConfig } from "next";

const config: NextConfig = {
  turbopack: { root: import.meta.dirname },
  devIndicators: false,
  agentRules: false,
  experimental: { turbopackFileSystemCacheForBuild: false },
};

export default config;
