import type { Page, Locator as PageLocator } from "playwright-core";

const largest = { width: 320, height: 160 };
const margin = 6;
const timeoutMs = 2000;

/* v8 ignore start */
function viewSize() {
  return { width: innerWidth, height: innerHeight };
}
/* v8 ignore stop */

export async function takePicture(
  page: Page,
  element: PageLocator,
): Promise<Uint8Array | undefined> {
  try {
    const box = await element.boundingBox({ timeout: timeoutMs });
    const view = await page.evaluate(viewSize);
    if (!box) return undefined;
    const x = Math.max(0, box.x - margin);
    const y = Math.max(0, box.y - margin);
    const width = Math.min(
      box.x + box.width + margin - x,
      view.width - x,
      largest.width,
    );
    const height = Math.min(
      box.y + box.height + margin - y,
      view.height - y,
      largest.height,
    );
    if (width < 1 || height < 1) return undefined;
    return await page.screenshot({
      clip: { x, y, width, height },
      scale: "css",
      timeout: timeoutMs,
    });
  } catch {
    return undefined;
  }
}
