export const subprotocol = "probevia";
const tokenPrefix = "token.";

export interface EngineConnection {
  port: number;
  token: string;
}

export function subprotocolsOf(token: string): string[] {
  return [subprotocol, `${tokenPrefix}${token}`];
}

export function tokenIn(header: string | undefined): string | undefined {
  return header
    ?.split(",")
    .map((name) => name.trim())
    .find((name) => name.startsWith(tokenPrefix))
    ?.slice(tokenPrefix.length);
}
