import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type TestFile, testFileSchema } from "@probevia/schema";
import { stringify } from "yaml";
import { safeFileName } from "./run-folder.js";

export const testsFolder = "tests";
const testSuffix = ".probe.yaml";

const keyOrder = Object.keys(testFileSchema.shape);

export function stringifyTest(test: TestFile): string {
  const entries = Object.entries(testFileSchema.parse(test)).sort(
    ([left], [right]) => keyOrder.indexOf(left) - keyOrder.indexOf(right),
  );
  return stringify(Object.fromEntries(entries), { lineWidth: 0 });
}

export async function writeNewTest(
  root: string,
  test: TestFile,
): Promise<string> {
  const folder = join(root, testsFolder);
  const name = safeFileName(test.name.trim());
  const text = stringifyTest(test);
  await mkdir(folder, { recursive: true });
  for (let copy = 1; ; copy += 1) {
    const suffix = copy === 1 ? "" : `-${copy}`;
    const file = join(folder, `${name}${suffix}${testSuffix}`);
    try {
      await writeFile(file, text, { flag: "wx" });
      return file;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}
