import { languages } from "@probevia/ui";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import StartLayout from "../src/app/(start)/layout";
import StartPage from "../src/app/(start)/page";
import * as changelog from "../src/app/[locale]/changelog/page";
import * as download from "../src/app/[locale]/download/page";
import * as localeLayout from "../src/app/[locale]/layout";
import * as home from "../src/app/[locale]/page";
import NotFound from "../src/app/global-not-found";
import robots from "../src/app/robots";
import sitemap from "../src/app/sitemap";
import request from "../src/i18n/request";
import { messagesOf } from "../src/messages";
import { menu, menuLinks } from "../src/navigation";

vi.mock("next-intl/server", () => ({
  setRequestLocale: () => {},
  getRequestConfig: (config: unknown) => config,
}));

const paramsOf = (locale: string) => ({ params: Promise.resolve({ locale }) });
const routes = { home, changelog, download };

it.each(languages)("builds every page in %s", async (language) => {
  for (const [name, route] of Object.entries(routes)) {
    const html = renderToStaticMarkup(
      await localeLayout.default({
        ...paramsOf(language),
        children: null,
      }),
    );
    expect(html).toContain(`<html lang="${language}">`);
    expect(await route.default(paramsOf(language))).toBeDefined();
    const info = await route.generateMetadata(paramsOf(language));
    const path = name === "home" ? "" : `/${name}`;
    expect(info.alternates?.canonical).toBe(`/${language}${path}`);
    expect(info.alternates?.languages).toEqual({
      th: `/th${path}`,
      en: `/en${path}`,
      "x-default": "/",
    });
    expect(info.title).toContain("Probevia");
  }
  expect(localeLayout.generateStaticParams()).toContainEqual({
    locale: language,
  });
});

it("offers both languages before the browser picks one", () => {
  const html = renderToStaticMarkup(
    <StartLayout>
      <StartPage />
    </StartLayout>,
  );
  expect(html).toContain('href="/th"');
  expect(html).toContain('href="/en"');
});

it("explains a missing page in both languages", () => {
  const html = renderToStaticMarkup(<NotFound />);
  for (const language of languages) {
    expect(html).toContain(messagesOf(language).missing.title);
  }
});

it("tells search engines about every page", () => {
  expect(robots().sitemap).toBe("http://localhost:3000/sitemap.xml");
  expect(sitemap()).toHaveLength(6);
});

it("loads the messages of the language, or Thai", async () => {
  const load = request as unknown as (options: {
    requestLocale: Promise<string | undefined>;
  }) => Promise<{ locale: string }>;
  const of = async (value?: string) =>
    (await load({ requestLocale: Promise.resolve(value) })).locale;
  expect(await of("en")).toBe("en");
  expect(await of()).toBe("th");
});

it("marks the current page and has room for more menu items", () => {
  const links = menuLinks("en", "download", (name) => name);
  expect(links).toHaveLength(menu.length);
  expect(
    links.filter(({ current }) => current).map(({ label }) => label),
  ).toEqual(["download"]);
});
