import { languages } from "@probevia/ui";
import type { MetadataRoute } from "next";
import { webAddress } from "../addresses";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return languages.flatMap((language) =>
    ["", "/download", "/changelog"].map((page) => ({
      url: `${webAddress}/${language}${page}`,
    })),
  );
}
