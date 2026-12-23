import type { StepReport, StorageChange } from "@probevia/schema";

export interface StoredItem extends StorageChange {
  id: string;
  fresh: boolean;
}

export interface StorageState {
  origin: string;
  items: StoredItem[];
}

export function storageAt(
  steps: readonly StepReport[],
  index: number,
): StorageState | undefined {
  const until = steps.slice(0, index + 1);
  const origin = until.findLast(({ storage }) => storage)?.storage?.origin;
  if (origin === undefined) return undefined;
  const items = new Map<string, StoredItem>();
  for (const [position, { storage }] of until.entries()) {
    if (storage?.origin !== origin) continue;
    for (const change of storage.changes) {
      const id = JSON.stringify([change.type, change.key, change.scope]);
      const fresh = position === index;
      if (change.change === "removed" && !fresh) {
        items.delete(id);
        continue;
      }
      const value = change.value ?? items.get(id)?.value;
      items.set(id, {
        ...change,
        ...(value === undefined ? {} : { value }),
        id,
        fresh,
      });
    }
  }
  return { origin, items: [...items.values()] };
}
