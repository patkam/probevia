export interface HarPair {
  name: string;
  value: string;
}

export interface HarPostData {
  mimeType: string;
  text?: string;
  params?: Partial<HarPair>[];
  comment?: string;
}

export interface HarContent {
  size: number;
  mimeType: string;
  text?: string;
  encoding?: string;
  comment?: string;
}

export interface HarRequest {
  method: string;
  url: string;
  headers: HarPair[];
  cookies: HarPair[];
  queryString: HarPair[];
  postData?: HarPostData;
  bodySize: number;
}

export interface HarResponse {
  status: number;
  statusText: string;
  headers: HarPair[];
  cookies: HarPair[];
  content: HarContent;
  redirectURL: string;
  bodySize: number;
  _failureText?: string | null;
}

export interface HarEntry {
  startedDateTime: string;
  time: number;
  request: HarRequest;
  response: HarResponse;
  timings?: Record<string, number>;
  _webSocketMessages?: { data: string; opcode: number }[];
  _resourceType?: string;
  _wasFulfilled?: boolean;
  _probeviaStep?: number;
}

export interface Har {
  log: {
    version: string;
    creator: { name: string; version: string };
    pages?: { id: string; title: string }[];
    entries: HarEntry[];
  };
}

export const networkScriptGlobal = "__probeviaNetwork";
export const mediaScriptGlobal = "__probeviaMedia";

export type RequestOutcome = "ok" | "failed" | "cancelled" | "pending";

export function outcomeOf(response: HarResponse): RequestOutcome {
  const { status, _failureText } = response;
  if (status >= 400) return "failed";
  if (_failureText) {
    return /abort|cancel/i.test(_failureText) ? "cancelled" : "failed";
  }
  return status > 0 ? "ok" : "pending";
}
