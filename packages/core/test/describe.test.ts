import type { Step } from "@probevia/schema";
import { expect, it } from "vitest";
import { describeStep } from "../src/index.js";

const css = { css: "#a" };

it.each<[string, Step]>([
  ["goto /", { goto: "/" }],
  ['click button "ส่ง"', { click: { role: "button", name: "ส่ง" } }],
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
  ['screenshot "x"', { screenshot: "x" }],
  ['screenshot "x"', { screenshot: { name: "x" } }],
  ["use", { use: "login" }],
])("describes %s", (text, step) => {
  expect(describeStep(step)).toBe(text);
});
