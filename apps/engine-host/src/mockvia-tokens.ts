import type { MockviaTokens } from "@probevia/core";

const placeOf = (url: string) => url.replace(/\/+$/, "");

export class TokenStore {
  readonly #tokens = new Map<string, string>();

  use(url: string, token: string | null): void {
    if (token === null) this.#tokens.delete(placeOf(url));
    else this.#tokens.set(placeOf(url), token);
  }

  readonly find: MockviaTokens = (url) => this.#tokens.get(placeOf(url));
}
