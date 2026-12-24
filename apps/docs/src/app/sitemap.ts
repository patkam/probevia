import { languages } from "@probevia/ui";
import type { MetadataRoute } from "next";
import { docsAddress } from "../addresses";
import { pageNames } from "../pages";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return languages.flatMap((language) =>
    ["", ...pageNames.map((name) => `/${name}`)].map((page) => ({
      url: `${docsAddress}/${language}${page}`,
    })),
  );
}
