// @vitest-environment jsdom
import { type Language, languages } from "@probevia/ui";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import StartLayout from "../src/app/(start)/layout";
import StartPage from "../src/app/(start)/page";
import * as docsPage from "../src/app/[locale]/[page]/page";
import * as localeLayout from "../src/app/[locale]/layout";
import * as overview from "../src/app/[locale]/page";
import * as practice from "../src/app/[locale]/practice/page";
import * as searchRoute from "../src/app/[locale]/search.json/route";
import NotFound from "../src/app/global-not-found";
import robots from "../src/app/robots";
import sitemap from "../src/app/sitemap";
import { PageSelect } from "../src/components/page-select";
import { PracticeShop } from "../src/components/practice-shop";
import { SearchBox } from "../src/components/search-box";
import { readPage } from "../src/content";
import { messagesOf } from "../src/messages";
import { neighbours, type PageName, pageNames, qaPages } from "../src/pages";

beforeEach(() => history.replaceState(null, "", "/"));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const paramsOf = (locale: Language, page: PageName = "record") => ({
  params: Promise.resolve({ locale, page }),
});

async function openPage(language: Language, name: PageName) {
  const { container } = render(
    await docsPage.default(paramsOf(language, name)),
  );
  return container;
}

it("goes through all pages in order and comes back to the overview", () => {
  expect(neighbours("quick-start").previous).toBeUndefined();
  expect(neighbours("config").next).toBeUndefined();
  expect(neighbours("troubleshooting").next).toBe("cli");
});

it.each(
  languages.flatMap((language) =>
    pageNames.map((name) => [language, name] as const),
  ),
)("builds %s/%s with its links and copy buttons", async (language, name) => {
  const container = await openPage(language, name);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
    readPage(language, name).title,
  );
  expect(container.querySelector('a[rel="prev"]')).not.toBeNull();
  expect(container.querySelector('a[rel="next"]')).not.toBeNull();
  const { copy } = messagesOf(language);
  expect(screen.queryAllByRole("button", { name: copy.copy })).toHaveLength(
    container.querySelectorAll("article pre").length,
  );
  const article = container.querySelector("article");
  const ids = [...(article?.querySelectorAll("[id]") ?? [])].map(
    ({ id }) => id,
  );
  expect(new Set(ids).size).toBe(ids.length);
  const other = language === "th" ? "en" : "th";
  expect(
    container.querySelector(`header a[href="/${other}/${name}"]`),
  ).not.toBeNull();
});

it.each(languages)(
  "links the terms on QA pages in %s",
  async (language) => {
    const known = new Set(
      [
        ...(await openPage(language, "glossary")).querySelectorAll("dl > div"),
      ].map(({ id }) => id),
    );
    cleanup();
    for (const name of qaPages.filter((page) => page !== "glossary")) {
      const container = await openPage(language, name);
      const terms = [
        ...container.querySelectorAll<HTMLAnchorElement>("a[data-term]"),
      ].map((link) => link.getAttribute("href") ?? "");
      expect(terms.length, name).toBeGreaterThan(0);
      for (const href of terms) {
        const [page, term] = href.split("#");
        expect(page).toBe(`/${language}/glossary`);
        expect(known).toContain(term);
      }
      cleanup();
    }
  },
  20_000,
);

it("does not turn terms on developer pages into links", async () => {
  const container = await openPage("en", "yaml");
  expect(container.querySelector("a[data-term]")).toBeNull();
});

it.each(languages)("builds the other routes in %s", async (language) => {
  const { container } = render(await overview.default(paramsOf(language)));
  const links = [...container.querySelectorAll("main a")].map((link) =>
    link.getAttribute("href"),
  );
  for (const name of pageNames) expect(links).toContain(`/${language}/${name}`);
  const html = renderToStaticMarkup(
    await localeLayout.default({ ...paramsOf(language), children: null }),
  );
  expect(html).toContain(`<html lang="${language}">`);
  const infos = await Promise.all([
    overview.generateMetadata(paramsOf(language)),
    docsPage.generateMetadata(paramsOf(language)),
    practice.generateMetadata(paramsOf(language)),
  ]);
  for (const info of infos) expect(info.title).toBeTruthy();
  expect(infos[1]?.alternates?.canonical).toBe(`/${language}/record`);
  const answer = await searchRoute.GET(new Request("http://x.test"), {
    ...paramsOf(language),
  });
  expect((await answer.json()).length).toBeGreaterThan(pageNames.length);
});

it("lists every page for the static export and for search engines", () => {
  expect(docsPage.generateStaticParams()).toHaveLength(pageNames.length);
  expect(localeLayout.generateStaticParams()).toHaveLength(2);
  expect(searchRoute.generateStaticParams()).toHaveLength(2);
  expect(sitemap()).toHaveLength((pageNames.length + 1) * 2);
  expect(robots().sitemap).toBe("http://localhost:3001/sitemap.xml");
});

it("offers both languages at the start and on a missing page", () => {
  const start = renderToStaticMarkup(
    <StartLayout>
      <StartPage />
    </StartLayout>,
  );
  const missing = renderToStaticMarkup(<NotFound />);
  for (const language of languages) {
    expect(start).toContain(`href="/${language}"`);
    expect(missing).toContain(messagesOf(language).missing.title);
  }
});

it("changes the page from the list on a small screen", () => {
  const open = vi.fn();
  render(
    <PageSelect
      label="Pages"
      current="/en/a"
      open={open}
      sections={[
        {
          name: "qa",
          title: "QA",
          links: [
            { label: "A", href: "/en/a", description: "" },
            { label: "B", href: "/en/b", description: "" },
          ],
        },
      ]}
    />,
  );
  fireEvent.change(screen.getByLabelText("Pages"), {
    target: { value: "/en/b" },
  });
  expect(open).toHaveBeenCalledWith("/en/b");
});

it("finds the products that the quick start asks for", async () => {
  render(await practice.default(paramsOf("en")));
  expect(screen.queryByRole("listitem")).toBeNull();
  cleanup();
  history.replaceState(null, "", "/en/practice?q=headphones");
  render(<PracticeShop language="en" notice="" />);
  const [first] = await screen.findAllByRole("listitem");
  if (!first) throw new Error("no product");
  expect(within(first).getByText("Wireless headphones A1")).toBeDefined();
  fireEvent.click(within(first).getByRole("button"));
  expect(screen.getByRole("status").textContent).not.toBe("");
  cleanup();
  history.replaceState(null, "", "/th/practice?q=zzz");
  render(<PracticeShop language="th" notice="" />);
  await waitFor(() =>
    expect(screen.getByRole("heading", { level: 2 })).toBeDefined(),
  );
  expect(screen.queryByRole("listitem")).toBeNull();
});

const entries = [
  {
    page: "record",
    title: "Record a test",
    heading: "",
    anchor: "",
    text: "Click a test",
  },
  {
    page: "check",
    title: "Check",
    heading: "About a test",
    anchor: "about",
    text: "Wait",
  },
];
const { search: labels } = messagesOf("en");

async function openSearch(answer: () => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(answer));
  const open = vi.fn();
  render(<SearchBox language="en" labels={labels} open={open} />);
  const box = screen.getByRole("combobox");
  await act(async () => fireEvent.focus(box));
  return { box, open };
}

it("searches with the keyboard", async () => {
  const { box, open } = await openSearch(async () => Response.json(entries));
  fireEvent.change(box, { target: { value: "test" } });
  expect(screen.getAllByRole("option")).toHaveLength(2);
  expect(box.getAttribute("aria-expanded")).toBe("true");
  const selected = () =>
    screen
      .getAllByRole("option")
      .map((option) => option.getAttribute("aria-selected"));
  expect(selected()).toEqual(["true", "false"]);
  fireEvent.keyDown(box, { key: "ArrowDown" });
  expect(selected()).toEqual(["false", "true"]);
  fireEvent.keyDown(box, { key: "ArrowDown" });
  fireEvent.keyDown(box, { key: "ArrowUp" });
  fireEvent.keyDown(box, { key: "Enter" });
  expect(open).toHaveBeenCalledExactlyOnceWith("/en/check#about");
  expect(box.getAttribute("aria-expanded")).toBe("false");
});

it("closes the results and says when nothing matches", async () => {
  const { box } = await openSearch(async () => Response.json(entries));
  fireEvent.change(box, { target: { value: "zebra" } });
  expect(screen.getByText(labels.none)).toBeDefined();
  fireEvent.keyDown(box, { key: "Enter" });
  fireEvent.keyDown(box, { key: "Escape" });
  expect(box.getAttribute("aria-expanded")).toBe("false");
  fireEvent.change(box, { target: { value: "record" } });
  const option = screen.getByRole("option");
  option.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(option);
  expect(box.getAttribute("aria-expanded")).toBe("false");
  fireEvent.change(box, { target: { value: "click" } });
  fireEvent.blur(box);
  expect(box.getAttribute("aria-expanded")).toBe("false");
});

it("loads the search data again after a failure", async () => {
  let works = false;
  const { box } = await openSearch(async () => {
    if (!works) throw new Error("offline");
    return Response.json(entries);
  });
  fireEvent.change(box, { target: { value: "test" } });
  expect(screen.getByText(labels.failed)).toBeDefined();
  works = true;
  await act(async () => fireEvent.focus(box));
  expect(screen.getAllByRole("option")).toHaveLength(2);
});
