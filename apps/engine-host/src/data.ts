import {
  displayPath,
  looksSecret,
  type OpenedData,
  readDataTable,
  toDataSource,
} from "@probevia/core";
import type { TestData } from "@probevia/protocol";
import type { TestFile } from "@probevia/schema";

export function toTestData(
  { file, sheet, sheets, columns, rows, ...state }: OpenedData,
  path: string,
): TestData {
  return {
    ...state,
    file: displayPath(file, path),
    ...(sheet === undefined ? {} : { sheet }),
    sheets: sheets ?? [],
    columns: columns.map((name) => ({ name, isSecret: looksSecret(name) })),
    rows: rows.map(({ number, line, values }) => ({ number, line, values })),
  };
}

const tableOf = async (path: string, { data }: Pick<TestFile, "data">) =>
  data === undefined
    ? undefined
    : readDataTable(path, toDataSource(data)).catch(() => undefined);

export async function dataColumns(
  path: string,
  test: TestFile,
): Promise<string[]> {
  return (await tableOf(path, test))?.columns ?? [];
}

export async function firstRow(
  path: string,
  test: TestFile,
): Promise<Readonly<Record<string, string>>> {
  return (await tableOf(path, test))?.rows[0]?.values ?? {};
}
