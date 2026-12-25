import type { RequestInterceptor } from "@probevia/core";
import type { BrowserContext, Route } from "playwright-core";

function joinHeaders(
  headers: readonly [string, string][],
): Record<string, string> {
  const joined: Record<string, string> = {};
  for (const [name, value] of headers) {
    const before = joined[name];
    const separator = name === "set-cookie" ? "\n" : ", ";
    joined[name] =
      before === undefined ? value : `${before}${separator}${value}`;
  }
  return joined;
}

async function answer(
  route: Route,
  interceptor: RequestInterceptor,
): Promise<void> {
  const request = route.request();
  const body = request.postDataBuffer();
  const reply = await interceptor.handle({
    method: request.method(),
    url: request.url(),
    headers: await request.allHeaders(),
    ...(body ? { body } : {}),
  });
  if (reply.action === "continue") return route.fallback();
  if (reply.action === "abort") return route.abort("connectionreset");
  return route.fulfill({
    status: reply.status,
    headers: joinHeaders(reply.headers),
    body: Buffer.from(reply.body),
  });
}

export async function installMocks(
  context: BrowserContext,
  interceptor: RequestInterceptor,
): Promise<void> {
  await context.route(
    (url) => interceptor.matches(url.href),
    (route) =>
      answer(route, interceptor).catch(() =>
        route.abort("failed").catch(() => {}),
      ),
  );
}
