import type { Step } from "@probevia/schema";
import {
  Document,
  isCollection,
  isMap,
  isScalar,
  type Node,
  visit,
} from "yaml";

const longestFlowLine = 80;

const hasLines = (node: Node) => {
  let found = false;
  visit(node, {
    Scalar: (_key, { value }) => {
      if (typeof value === "string" && value.includes("\n")) found = true;
    },
  });
  return found;
};

function write(document: Document): string {
  return document.toString({ lineWidth: 0 });
}

export function stringifyStep(step: Step): string {
  const document = new Document([step]);
  const values = isMap(document.getIn([0]))
    ? (document.getIn([0]) as { items: { value: unknown }[] }).items
        .map(({ value }) => value)
        .filter(isCollection)
    : [];
  for (const value of values) value.flow = true;
  const text = write(document);
  const tooLong = text
    .split("\n")
    .some((line) => [...line].length > longestFlowLine);
  for (const value of values) {
    if (!isMap(value) || !(tooLong || hasLines(value))) continue;
    value.flow = false;
    for (const { value: inner } of value.items) {
      if (isCollection(inner)) inner.flow = true;
      if (isScalar(inner) && String(inner.value).includes("\n")) {
        inner.type = "BLOCK_LITERAL";
      }
    }
  }
  return write(document);
}
