// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  chooseLanguage,
  LanguageFromLink,
  LanguageRedirect,
  LanguageSwitch,
  languageKey,
  linkWithLanguage,
  otherLanguage,
  pathInLanguage,
  siteAddress,
} from "../src/index";
import { readSavedLanguage, saveLanguage } from "../src/language";

beforeEach(() => {
  localStorage.clear();
  history.replaceState(null, "", "/th");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("prefers the saved language, then the browser's, then English", () => {
  expect(chooseLanguage("th", ["en-US"])).toBe("th");
  expect(chooseLanguage(null, ["fr-FR", "th-TH", "en"])).toBe("th");
  expect(chooseLanguage("xx", ["fr-FR"])).toBe("en");
  expect(otherLanguage("th")).toBe("en");
  expect(otherLanguage("en")).toBe("th");
});

it("keeps the page when the language of a path changes", () => {
  expect(pathInLanguage("/th/download", "en")).toBe("/en/download");
  expect(pathInLanguage("/th", "en")).toBe("/en");
  expect(pathInLanguage("/", "th")).toBe("/th");
  expect(pathInLanguage("/thailand", "en")).toBe("/en/thailand");
});

it("adds the language to a link without losing its query and anchor", () => {
  expect(linkWithLanguage("https://a.test/th", "th")).toBe(
    "https://a.test/th?lang=th",
  );
  expect(linkWithLanguage("https://a.test/th?q=1#x", "en")).toBe(
    "https://a.test/th?q=1&lang=en#x",
  );
});

it("remembers the language that was chosen in the switch", () => {
  render(<LanguageSwitch language="th" path="/th/changelog" label="ภาษา" />);
  const english = screen.getByRole("link", { name: "EN English" });
  expect(english.getAttribute("href")).toBe("/en/changelog");
  expect(
    screen.getByRole("link", { name: "ไทย" }).getAttribute("aria-current"),
  ).toBe("true");
  english.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(english);
  expect(localStorage.getItem(languageKey)).toBe("en");
});

it("takes the language from a link of the other site and cleans the address", () => {
  history.replaceState(null, "", "/en/cli?lang=en&from=web#install");
  render(<LanguageFromLink />);
  expect(readSavedLanguage()).toBe("en");
  expect(location.pathname + location.search + location.hash).toBe(
    "/en/cli?from=web#install",
  );
});

it("ignores a language it does not know", () => {
  history.replaceState(null, "", "/en?lang=fr");
  render(<LanguageFromLink />);
  expect(readSavedLanguage()).toBeNull();
  expect(location.search).toBe("?lang=fr");
});

it("opens the saved language from the start page", () => {
  saveLanguage("th");
  const open = vi.fn();
  render(<LanguageRedirect open={open} />);
  expect(open).toHaveBeenCalledExactlyOnceWith("/th");
});

it("works when the browser blocks storage", () => {
  const blocked = () => {
    throw new Error("blocked");
  };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
  expect(readSavedLanguage()).toBeNull();
  expect(() => saveLanguage("en")).not.toThrow();
});

it("needs a real address when it is deployed", () => {
  expect(siteAddress("web", "https://probevia.test/", true)).toBe(
    "https://probevia.test",
  );
  expect(siteAddress("docs", undefined, false)).toBe("http://localhost:3001");
  expect(() => siteAddress("docs", undefined, true)).toThrow(
    "NEXT_PUBLIC_DOCS_URL",
  );
});
