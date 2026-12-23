import type { StepStorage, StorageChange } from "@probevia/schema";
import type { StorageSnapshot } from "./driver.js";
import { hideIfSecret, maskText, type SecretRegistry } from "./secrets.js";

const longestValue = 2048;
const shownAtStart = 4;
const shownAtEnd = 3;

type StoredValue = Pick<
  StorageChange,
  "type" | "key" | "scope" | "httpOnly"
> & {
  value: string;
};

function* valuesOf(snapshot: StorageSnapshot): Generator<StoredValue> {
  for (const type of ["localStorage", "sessionStorage"] as const) {
    for (const [key, value] of Object.entries(snapshot[type] ?? {})) {
      yield { type, key, value };
    }
  }
  for (const { name, value, domain, path, httpOnly } of snapshot.cookies) {
    yield {
      type: "cookie",
      key: name,
      value,
      scope: `${domain}${path}`,
      ...(httpOnly ? { httpOnly } : {}),
    };
  }
}

function shorten(value: string): string {
  return value.length < (shownAtStart + shownAtEnd) * 2
    ? maskText
    : `${value.slice(0, shownAtStart)}…${value.slice(-shownAtEnd)}`;
}

export class StorageDiff {
  readonly #secrets: SecretRegistry;
  readonly #known = new Map<string, Map<string, StoredValue>>();

  constructor(secrets: SecretRegistry) {
    this.#secrets = secrets;
  }

  next(snapshot: StorageSnapshot): StepStorage {
    const { origin } = snapshot;
    const before = this.#known.get(origin) ?? new Map<string, StoredValue>();
    const after = new Map<string, StoredValue>();
    const changes: StorageChange[] = [];
    for (const item of valuesOf(snapshot)) {
      const id = JSON.stringify([item.type, item.key, item.scope]);
      const old = before.get(id);
      after.set(id, item);
      if (old?.value === item.value) continue;
      changes.push({
        ...this.#describe(item),
        change: old ? "changed" : "added",
        value: this.#show(item),
      });
    }
    for (const [id, item] of before) {
      if (after.has(id)) continue;
      if (item.type !== "cookie" && snapshot[item.type] === undefined) {
        after.set(id, item);
      } else {
        changes.push({ ...this.#describe(item), change: "removed" });
      }
    }
    this.#known.set(origin, after);
    return { origin, changes };
  }

  #describe({ type, key, scope, httpOnly }: StoredValue) {
    return {
      type,
      key: this.#secrets.mask(key),
      ...(scope === undefined ? {} : { scope }),
      ...(httpOnly ? { httpOnly } : {}),
    };
  }

  #show({ key, value, httpOnly }: StoredValue): string {
    const masked = this.#secrets.mask(hideIfSecret(key, value));
    if (masked !== value) return this.#cut(masked);
    return httpOnly ? shorten(value) : this.#cut(value);
  }

  #cut(value: string): string {
    return value.length > longestValue
      ? `${value.slice(0, longestValue)}…`
      : value;
  }
}
