import {
  type Har,
  type HarContent,
  type HarEntry,
  type HarPair,
  type HarPostData,
  outcomeOf,
} from "@probevia/schema";
import {
  hideIfSecret,
  looksSecret,
  maskText,
  type SecretRegistry,
} from "./secrets.js";

const longestBody = 1024 * 1024;
const tooLong = "ไม่ได้เก็บเนื้อหา เพราะใหญ่เกิน 1 MB";
const hasSecret = "ไม่ได้เก็บเนื้อหา เพราะมีค่าลับอยู่ในไฟล์";
const secretHeader = /^(authorization|proxy-authorization|cookie|set-cookie)$/i;

const jsonPair =
  /"((?:\\.|[^"\\])*)"(\s*:\s*)(?:"(?:\\.|[^"\\])*"|-?\d[\w.+-]*)/g;
const formPair = /(^|[?&#])([^=&?#]+)=([^&#]*)/g;
const multipartPair =
  /(name="([^"]*)"[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*\r?\n)([\s\S]*?)(?=\r?\n--)/g;

export interface StepStart {
  number: number;
  startedAt: number;
}

export interface NetworkSummary {
  requests: number;
  failed: number;
  bytes: number;
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text.replaceAll("+", " "));
  } catch {
    return text;
  }
}

function hideInForm(text: string): string {
  return text.replace(formPair, (whole, before, name) =>
    looksSecret(decoded(name)) ? `${before}${name}=${maskText}` : whole,
  );
}

function hideInJson(text: string): string {
  return text.replace(jsonPair, (whole, name, colon) =>
    looksSecret(name) ? `"${name}"${colon}"${maskText}"` : whole,
  );
}

function hideInMultipart(text: string): string {
  return text.replace(multipartPair, (whole, head, name) =>
    looksSecret(name) ? `${head}${maskText}` : whole,
  );
}

function hideNamedValues(text: string, mimeType: string): string {
  if (/json/i.test(mimeType)) return hideInJson(text);
  if (/x-www-form-urlencoded/i.test(mimeType)) return hideInForm(text);
  if (/^multipart\//i.test(mimeType)) return hideInMultipart(text);
  return text;
}

class HarCleaner {
  readonly #secrets: SecretRegistry;

  constructor(secrets: SecretRegistry) {
    this.#secrets = secrets;
  }

  entry(entry: HarEntry): HarEntry {
    const { request, response, timings = {} } = entry;
    const { postData } = request;
    const messages = entry._webSocketMessages;
    return {
      ...entry,
      time: Math.max(0, entry.time),
      timings: {
        ...timings,
        send: Math.max(0, timings.send ?? 0),
        wait: Math.max(0, timings.wait ?? 0),
        receive: Math.max(0, timings.receive ?? 0),
      },
      request: {
        ...request,
        url: this.#url(request.url),
        headers: this.#headers(request.headers),
        cookies: this.#cookies(request.cookies),
        queryString: this.#pairs(request.queryString),
        ...(postData ? { postData: this.#postData(postData) } : {}),
      },
      response: {
        ...response,
        headers: this.#headers(response.headers),
        cookies: this.#cookies(response.cookies),
        content: this.#content(response.content),
        redirectURL: this.#url(response.redirectURL),
      },
      ...(messages ? { _webSocketMessages: this.#messages(messages) } : {}),
    };
  }

  text(text: string): string {
    return this.#secrets.mask(text);
  }

  #url(url: string): string {
    return this.text(hideInForm(url));
  }

  #headers(headers: HarPair[]): HarPair[] {
    return headers.map(({ name, value }) => {
      if (secretHeader.test(name)) return { name, value: maskText };
      return { name, value: this.#url(hideIfSecret(name, value)) };
    });
  }

  #cookies(cookies: HarPair[]): HarPair[] {
    return cookies.map((cookie) => ({ ...cookie, value: maskText }));
  }

  #pairs(pairs: HarPair[]): HarPair[] {
    return pairs.map(({ name, value }) => ({
      name: this.text(name),
      value: this.text(hideIfSecret(name, value)),
    }));
  }

  #postData({ text, params, ...rest }: HarPostData): HarPostData {
    if (text !== undefined && text.length > longestBody) {
      return { ...rest, comment: tooLong };
    }
    return {
      ...rest,
      ...(params
        ? {
            params: params.map(({ name = "", value = "" }) => ({
              name: this.text(name),
              value: this.text(hideIfSecret(name, value)),
            })),
          }
        : {}),
      ...(text === undefined
        ? {}
        : { text: this.text(hideNamedValues(text, rest.mimeType)) }),
    };
  }

  #content({ text, ...rest }: HarContent): HarContent {
    if (text === undefined) return rest;
    const { encoding, ...plain } = rest;
    if (rest.size > longestBody || text.length > longestBody * 2) {
      return { ...plain, comment: tooLong };
    }
    if (encoding === "base64") {
      const inside = Buffer.from(text, "base64").toString();
      return this.text(inside) === inside
        ? { ...rest, text }
        : { ...plain, comment: hasSecret };
    }
    return {
      ...rest,
      text: this.text(hideNamedValues(text, rest.mimeType)),
    };
  }

  #messages(messages: NonNullable<HarEntry["_webSocketMessages"]>) {
    let length = 0;
    return messages
      .filter(({ data }) => {
        length += data.length;
        return length <= longestBody;
      })
      .map((message) => ({
        ...message,
        data: this.text(hideInJson(message.data)),
      }));
  }
}

function stepAt(time: number, steps: readonly StepStart[]) {
  const step = steps.findLast(({ startedAt }) => startedAt <= time);
  return step ? { _probeviaStep: step.number } : {};
}

export function cleanHar(
  { log }: Har,
  steps: readonly StepStart[],
  secrets: SecretRegistry,
): Har {
  const cleaner = new HarCleaner(secrets);
  return {
    log: {
      ...log,
      pages: (log.pages ?? []).map((page) => ({
        ...page,
        title: cleaner.text(page.title),
      })),
      entries: log.entries
        .filter(({ _wasFulfilled }) => !_wasFulfilled)
        .map((entry) => ({
          ...cleaner.entry(entry),
          ...stepAt(Date.parse(entry.startedDateTime), steps),
        })),
    },
  };
}

export function summarizeHar({ log: { entries } }: Har): NetworkSummary {
  return {
    requests: entries.length,
    failed: entries.filter(({ response }) => outcomeOf(response) === "failed")
      .length,
    bytes: entries.reduce(
      (sum, { response }) => sum + Math.max(0, response.content.size),
      0,
    ),
  };
}
