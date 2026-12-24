import type { MetadataRoute } from "next";
import { docsAddress } from "../addresses";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${docsAddress}/sitemap.xml`,
  };
}
