import { createRequire } from "node:module";
import { resolve } from "node:path";

const { chromium } = createRequire(resolve("packages/driver-web/package.json"))(
  "playwright-core",
);
const { URL: url, PASSWORD, P } = process.env;
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1300, height: 900 },
  locale: "en-US",
});
let n = 0;
const shot = async () => {
  const image = (await page.screenshot({ type: "jpeg", quality: 50 })).toString(
    "base64",
  );
  n += 1;
  for (const [part] of image.matchAll(/.{1,4000}/g))
    console.log(`IMG gitlab-${n} ${part}`);
};
try {
  await page.goto(`${url}/users/sign_in`);
  await page.fill("#user_login", "root");
  await page.fill("#user_password", PASSWORD);
  await page.keyboard.press("Enter");
  await page.waitForURL((u) => !u.pathname.includes("sign_in"));
  await page.goto(`${url}/root/trial/-/pipelines/${P}/test_report`);
  await page.waitForTimeout(5000);
  await shot();
  await page.getByText("probevia", { exact: true }).last().click();
  await page.waitForTimeout(3000);
  await shot();
  await page.getByRole("button", { name: "View details" }).first().click();
  await page.waitForTimeout(1500);
  await shot();
  console.log(
    "GITLAB UI",
    (await page.locator("[role=dialog], .modal").last().innerText()).slice(
      0,
      1200,
    ),
  );
  const link = page
    .locator("[role=dialog] a, .modal a")
    .filter({ hasText: /./ });
  for (const a of await link.all())
    console.log("LINK", await a.getAttribute("href"));
} catch (e) {
  console.log("GITLAB UI ERROR", e.message);
  await shot();
}
await browser.close();
