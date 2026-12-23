export function nativeImport(url: string): Promise<unknown> {
  return import(url);
}
