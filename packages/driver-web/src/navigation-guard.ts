import type { RefuseNavigation } from "@probevia/core";
import type { Step } from "@probevia/schema";
import type { Frame, Page, Request, Route } from "playwright-core";

const mostRedirects = 20;
const emptyPage = "about:blank";

function frameOf(request: Request): Frame | undefined {
  try {
    return request.frame();
  } catch {
    return undefined;
  }
}

export class NavigationGuard {
  readonly #page: Page;
  readonly #refuse: RefuseNavigation;
  #refusal: string | undefined;

  private constructor(page: Page, refuse: RefuseNavigation) {
    this.#page = page;
    this.#refuse = refuse;
  }

  static async install(
    page: Page,
    refuse: RefuseNavigation,
  ): Promise<NavigationGuard> {
    const guard = new NavigationGuard(page, refuse);
    const context = page.context();
    await context.route("**/*", (route) => guard.#handle(route));
    if (context.browser()?.browserType().name() === "chromium") {
      await guard.#stopRedirects();
    } else {
      page.on("request", (request) => guard.#leaveRedirect(request));
    }
    return guard;
  }

  check(step?: Step, baseUrl?: string): void {
    if (step && "goto" in step && URL.canParse(step.goto, baseUrl)) {
      this.#refuses(new URL(step.goto, baseUrl).href);
    }
    const refusal = this.#refusal;
    this.#refusal = undefined;
    if (refusal !== undefined) throw new Error(refusal);
  }

  #refuses(url: string): boolean {
    const refusal = this.#refuse(url);
    this.#refusal ??= refusal;
    return refusal !== undefined;
  }

  async #handle(route: Route): Promise<void> {
    const request = route.request();
    if (!request.isNavigationRequest()) return route.fallback();
    const frame = frameOf(request);
    if (frame?.parentFrame()) return route.fallback();
    if (this.#refuses(request.url())) return route.abort("aborted");
    if (frame === this.#page.mainFrame()) return route.fallback();
    return this.#openPopup(route);
  }

  async #openPopup(route: Route): Promise<void> {
    try {
      let response = await route.fetch({ maxRedirects: 0 });
      for (let count = 0; count < mostRedirects; count += 1) {
        const { location } = response.headers();
        const redirects = response.status() >= 300 && response.status() < 400;
        if (!redirects || location === undefined) {
          return await route.fulfill({ response });
        }
        const next = new URL(location, response.url()).href;
        if (this.#refuses(next)) break;
        response = await this.#page
          .context()
          .request.get(next, { maxRedirects: 0 });
      }
      await route.abort("aborted");
    } catch {
      await route.abort("failed").catch(() => {});
    }
  }

  async #stopRedirects(): Promise<void> {
    const session = await this.#page.context().newCDPSession(this.#page);
    const { frameTree } = await session.send("Page.getFrameTree");
    session.on("Fetch.requestPaused", ({ requestId, frameId, request }) => {
      const refused =
        frameId === frameTree.frame.id && this.#refuses(request.url);
      const answer = refused
        ? session.send("Fetch.failRequest", {
            requestId,
            errorReason: "Aborted",
          })
        : session.send("Fetch.continueRequest", { requestId });
      answer.catch(() => {});
    });
    await session.send("Fetch.enable", {
      patterns: [{ resourceType: "Document" }],
    });
  }

  #leaveRedirect(request: Request): void {
    if (
      request.isNavigationRequest() &&
      request.redirectedFrom() !== null &&
      frameOf(request) === this.#page.mainFrame() &&
      this.#refuses(request.url())
    ) {
      this.#page.goto(emptyPage).catch(() => {});
    }
  }
}
