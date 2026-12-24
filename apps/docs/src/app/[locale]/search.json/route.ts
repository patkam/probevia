import { type Language, languages } from "@probevia/ui";
import { buildSearchIndex } from "../../../search-index";

export const dynamic = "force-static";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string }> },
) {
  const { locale } = await params;
  return Response.json(buildSearchIndex(locale as Language));
}

export function generateStaticParams() {
  return languages.map((locale) => ({ locale }));
}
