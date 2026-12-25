import type { MockCoverage } from "@probevia/schema";

export type CoveredMock = MockCoverage["mocks"][number];

export interface UnusedWire {
  mock: string;
  method: string;
  url: string;
  status: number | undefined;
  response: string;
  matcher: string | undefined;
}

export function percentOf(used: number, total: number): number {
  return total === 0 ? 100 : Math.floor((used / total) * 100);
}

export function usedWires({ wires }: CoveredMock): number {
  return wires.filter(({ count }) => count > 0).length;
}

export function unusedWires({ mocks }: MockCoverage): UnusedWire[] {
  return mocks.flatMap(({ mock, method, url, wires }) =>
    wires
      .filter(({ count }) => count === 0)
      .map(({ status, response, matcher }) => ({
        mock,
        method,
        url,
        status,
        response,
        matcher,
      })),
  );
}
