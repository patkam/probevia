import type { NextConfig } from "next";

const config: NextConfig = {
  output: "export",
  transpilePackages: ["@probevia/ui"],
  images: { unoptimized: true },
  devIndicators: false,
  experimental: { globalNotFound: true },
};

export default config;
