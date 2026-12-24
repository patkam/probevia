import { randomInt } from "node:crypto";
import { type UniqueName, uniqueNames, uniquePrefix } from "@probevia/schema";

export type UniqueValues = Readonly<Record<UniqueName, string>>;

export function createUniqueValues(): UniqueValues {
  const random = randomInt(36 ** 4)
    .toString(36)
    .padStart(4, "0");
  const id = `${Date.now().toString(36)}${random}`;
  return {
    id,
    number: String(randomInt(1_000_000_000, 10_000_000_000)),
    email: `qa-${id}@example.com`,
  };
}

export function asVariables(values: UniqueValues): Record<string, string> {
  return Object.fromEntries(
    uniqueNames.map((name) => [`${uniquePrefix}${name}`, values[name]]),
  );
}
