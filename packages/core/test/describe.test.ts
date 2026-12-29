import { resolve } from "node:path";
import type { Step } from "@probevia/schema";
import { expect, it } from "vitest";
import { describeStep } from "../src/index.js";

const css = { css: "#a" };

it.each<[string, Step]>([
  ["goto /", { goto: "/" }],
  ['click button "ส่ง"', { click: { role: "button", name: "ส่ง" } }],
  ['doubleClick css "#a"', { doubleClick: css }],
  ["hover button", { hover: { role: "button" } }],
  [
    'type "x" → placeholder "p"',
    {
      type: {
        into: { exact: true, placeholder: "p", fallback: [css] },
        text: "x",
      },
    },
  ],
  ['select "x" → css "#a"', { select: { from: css, option: "x" } }],
  ['upload "x", "y" → css "#a"', { upload: { into: css, files: ["x", "y"] } }],
  ["press Enter", { press: "Enter" }],
  ["press Enter", { press: { key: "Enter" } }],
  ['press Enter → css "#a"', { press: { key: "Enter", into: css } }],
  ["wait 5s", { wait: "5s" }],
  ['wait css "#a" visible', { wait: { for: css } }],
  ['expect text "x"', { expect: { text: "x" } }],
  ['expect css "#a" text "x"', { expect: { ...css, text: "x" } }],
  [
    'expect css "#a" count min 1 hidden',
    { expect: { ...css, count: { min: 1 }, hidden: true } },
  ],
  ['expect url contains "x"', { expect: { url: { contains: "x" } } }],
  ["dialog accept", { dialog: "accept" }],
  ["dialog dismiss", { dialog: { answer: "dismiss" } }],
  [
    'dialog accept text "x" message contains "y"',
    { dialog: { answer: "accept", text: "x", message: { contains: "y" } } },
  ],
  ["tab 2", { tab: 2 }],
  ["tab close", { tab: "close" }],
  ['read css "#a" → order', { read: { from: css, saveAs: "order" } }],
  ['screenshot "x"', { screenshot: "x" }],
  ['screenshot "x"', { screenshot: { name: "x" } }],
  [
    'storage set cookie "a" = "1"',
    { storage: { type: "cookie", key: "a", value: "1", set: true } },
  ],
  [
    'storage set localStorage "api_key" = "••••"',
    {
      storage: { type: "localStorage", key: "api_key", value: "1", set: true },
    },
  ],
  [
    'storage expect cookie "a" contains "1"',
    { storage: { type: "cookie", key: "a", expect: { contains: "1" } } },
  ],
  [
    'storage expect cookie "token" equals "••••"',
    { storage: { type: "cookie", key: "token", expect: { equals: "1" } } },
  ],
  [
    'storage expect cookie "a" exists false',
    { storage: { type: "cookie", key: "a", expect: { exists: false } } },
  ],
  [
    'storage remove sessionStorage "a"',
    { storage: { type: "sessionStorage", key: "a", remove: true } },
  ],
  ["storage clear cookie", { storage: { type: "cookie", clear: true } }],
  ['download "a.csv"', { download: "a.csv" }],
  [
    'file "out/a.csv" exists true contains "x"',
    { file: { path: "out/a.csv", expect: { exists: true, contains: "x" } } },
  ],
  [
    'file "a.csv" sizeMin 1',
    { file: { path: resolve("out/a.csv"), expect: { sizeMin: 1 } } },
  ],
  ['shell "npm run seed"', { shell: { run: "npm run seed" } }],
  ["use", { use: "login" }],
])("describes %s", (text, step) => {
  expect(describeStep(step)).toBe(text);
});
