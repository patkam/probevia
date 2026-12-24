import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const config: NextConfig = {
  output: "export",
  transpilePackages: ["@probevia/ui"],
  images: { unoptimized: true },
  devIndicators: false,
  experimental: { globalNotFound: true },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(config);
