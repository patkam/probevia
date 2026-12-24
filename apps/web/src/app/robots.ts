import type { MetadataRoute } from "next";
import { webAddress } from "../addresses";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${webAddress}/sitemap.xml`,
  };
}
