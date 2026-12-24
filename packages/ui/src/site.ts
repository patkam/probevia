export const githubUrl = "https://github.com/patkam/probevia";
export const releasesUrl = `${githubUrl}/releases`;
export const issuesUrl = `${githubUrl}/issues`;
export const discussionsUrl = `${githubUrl}/discussions`;

export function repoFileUrl(path: string): string {
  return `${githubUrl}/blob/main/${path}`;
}

export function baseUrl(value: string | undefined, fallback: string): string {
  const url = value?.trim() || fallback;
  return url.replace(/\/+$/, "");
}

export const webUrl = baseUrl(
  process.env.NEXT_PUBLIC_WEB_URL,
  "http://localhost:3000",
);

export const docsUrl = baseUrl(
  process.env.NEXT_PUBLIC_DOCS_URL,
  "http://localhost:3001",
);
