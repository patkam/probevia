import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const products = [
  { name: "หูฟังไร้สาย รุ่น A1", price: 1290 },
  { name: "หูฟังครอบหู รุ่น B2", price: 2490 },
  { name: "สายชาร์จ USB-C", price: 199 },
  { name: "ลำโพงพกพา", price: 890 },
];
const resultsDelayMs = 300;

const escapeHtml = (value) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function page(title, query, content) {
  return `<!doctype html>
<html lang="th">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body>
<header>
  <h1>ร้านตัวอย่าง</h1>
  <form action="/search">
    <input type="search" name="q" placeholder="ค้นหาสินค้า" data-testid="search-input" value="${escapeHtml(query)}">
    <button class="search">ค้นหา</button>
  </form>
</header>
<main>${content}</main>
</body>
</html>`;
}

function resultsPage(query) {
  const cards = products
    .filter(({ name }) => name.includes(query))
    .map(
      ({ name, price }) =>
        `<li class="card" data-testid="product-card"><span class="name">${escapeHtml(name)}</span> <span class="price">${price} บาท</span></li>`,
    );
  const results =
    cards.length > 0
      ? `<ul class="results">${cards.join("")}</ul>`
      : "<p>ไม่พบสินค้า</p>";
  return page(
    "ผลการค้นหา",
    query,
    `<h2>ผลการค้นหา</h2>
<div id="results">กำลังโหลด</div>
<template id="loaded">${results}</template>
<script>
setTimeout(() => {
  document.querySelector("#results").replaceChildren(document.querySelector("#loaded").content);
}, ${resultsDelayMs});
</script>`,
  );
}

const homeContent = `<p>พิมพ์ชื่อสินค้าแล้วกดค้นหา</p>
<aside id="welcome" hidden>ยินดีต้อนรับสู่ร้านตัวอย่าง <button>เข้าใจแล้ว</button></aside>
<script>
const welcome = document.querySelector("#welcome");
welcome.hidden = localStorage.getItem("welcome_seen") === "yes";
welcome.querySelector("button").addEventListener("click", () => {
  localStorage.setItem("welcome_seen", "yes");
  welcome.hidden = true;
});
</script>`;

const routes = new Map([
  ["/", () => page("ร้านตัวอย่าง", "", homeContent)],
  ["/search", (url) => resultsPage(url.searchParams.get("q") ?? "")],
]);

export async function startShop(port = 0) {
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    const render = routes.get(url.pathname);
    response.writeHead(render ? 200 : 404, {
      "content-type": "text/html; charset=utf-8",
    });
    response.end(render ? render(url) : page("ไม่พบหน้า", "", "<p>ไม่พบหน้านี้</p>"));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const shop = await startShop(Number(process.argv[2] ?? 4173));
  console.log(`ร้านตัวอย่างเปิดอยู่ที่ ${shop.url} กด Ctrl+C เพื่อปิด`);
}
