export const elementKinds = [
  "button",
  "link",
  "field",
  "select",
  "checkbox",
  "radio",
  "heading",
  "image",
  "item",
  "text",
  "element",
] as const;

export type ElementKind = (typeof elementKinds)[number];
