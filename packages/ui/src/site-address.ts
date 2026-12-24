const localAddress = {
  web: "http://localhost:3000",
  docs: "http://localhost:3001",
} as const;

export function siteAddress(
  site: keyof typeof localAddress,
  value: string | undefined,
  mustBeSet: boolean,
): string {
  if (value) return value.replace(/\/+$/, "");
  if (mustBeSet) {
    throw new Error(`ต้องตั้ง NEXT_PUBLIC_${site.toUpperCase()}_URL ก่อน deploy`);
  }
  return localAddress[site];
}
