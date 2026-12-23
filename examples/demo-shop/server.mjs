import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const products = [
  { name: "หูฟังไร้สาย รุ่น A1", price: 1290 },
  { name: "หูฟังครอบหู รุ่น B2", price: 2490 },
  { name: "สายชาร์จ USB-C", price: 199 },
  { name: "ลำโพงพกพา", price: 890, soldOut: true },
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
        `<li class="card" data-testid="product-card"><span class="name">${escapeHtml(name)}</span> <span class="price">${price} บาท</span> <button data-product="${escapeHtml(name)}">ใส่ตะกร้า</button></li>`,
    );
  const results =
    cards.length > 0
      ? `<ul class="results">${cards.join("")}</ul>`
      : "<p>ไม่พบสินค้า</p>";
  return page(
    "ผลการค้นหา",
    query,
    `<h2>ผลการค้นหา</h2>
<p role="status"></p>
<div id="results">กำลังโหลด</div>
<template id="loaded">${results}</template>
<script>
setTimeout(() => {
  document.querySelector("#results").replaceChildren(document.querySelector("#loaded").content);
}, ${resultsDelayMs});
document.addEventListener("click", async ({ target }) => {
  const { product } = target.dataset;
  if (!product) return;
  const cart = localStorage.getItem("cart_id") ?? "cart-" + Date.now();
  localStorage.setItem("cart_id", cart);
  const response = await fetch("/api/cart", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cart, product }),
  });
  const { message } = await response.json();
  document.querySelector("[role=status]").textContent = message;
});
</script>`,
  );
}

const productsCsv = () =>
  ["name,price", ...products.map(({ name, price }) => `${name},${price}`)]
    .join("\n")
    .concat("\n");

const homeContent = `<p>พิมพ์ชื่อสินค้าแล้วกดค้นหา</p>
<p><a href="/products.csv" download>ดาวน์โหลดรายการสินค้า</a></p>
<aside id="welcome" hidden>ยินดีต้อนรับสู่ร้านตัวอย่าง <button>เข้าใจแล้ว</button></aside>
<script>
const welcome = document.querySelector("#welcome");
welcome.hidden = localStorage.getItem("welcome_seen") === "yes";
welcome.querySelector("button").addEventListener("click", () => {
  localStorage.setItem("welcome_seen", "yes");
  welcome.hidden = true;
});
</script>`;

const demoPassword = "demo-shop";

const loginContent = (error = "") => `<h2>เข้าสู่ระบบ</h2>
<p role="alert">${escapeHtml(error)}</p>
<form method="post" action="/login">
  <label>อีเมล <input name="email" type="email"></label>
  <label>รหัสผ่าน <input name="password" type="password"></label>
  <button>เข้าสู่ระบบ</button>
</form>`;

const accountContent = (email) => `<h2>บัญชีของฉัน</h2>
<p data-testid="email">${escapeHtml(email)}</p>
<form method="post" action="/logout"><button>ออกจากระบบ</button></form>`;

function memberOf(request) {
  const session = /(?:^|; )member=([^;]*)/.exec(request.headers.cookie ?? "");
  return session ? decodeURIComponent(session[1]) : "";
}

async function bodyOf(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString();
}

function addToCart({ cart, product }) {
  const found = products.find(({ name }) => name === product);
  return found?.soldOut
    ? { status: 409, body: { error: "sold_out", message: "สินค้าหมด" } }
    : {
        status: 200,
        body: { cart, items: [found], message: "ใส่ตะกร้าแล้ว" },
      };
}

async function handlePost(path, request) {
  const form = new URLSearchParams(await bodyOf(request));
  const email = form.get("email") ?? "";
  if (path === "/logout") {
    return { location: "/login", cookie: "member=; Path=/; Max-Age=0" };
  }
  return email && form.get("password") === demoPassword
    ? {
        location: "/account",
        cookie: `member=${encodeURIComponent(email)}; Path=/; HttpOnly`,
      }
    : { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" };
}

const routes = new Map([
  ["/login", () => page("เข้าสู่ระบบ", "", loginContent())],
  [
    "/account",
    (_url, member) =>
      page("บัญชีของฉัน", "", member ? accountContent(member) : loginContent()),
  ],
  ["/", () => page("ร้านตัวอย่าง", "", homeContent)],
  ["/search", (url) => resultsPage(url.searchParams.get("q") ?? "")],
]);

export async function startShop(port = 0) {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    const headers = { "content-type": "text/html; charset=utf-8" };
    if (request.method === "POST" && /^\/(login|logout)$/.test(url.pathname)) {
      const result = await handlePost(url.pathname, request);
      if (result.error) {
        response.writeHead(401, headers);
        response.end(page("เข้าสู่ระบบ", "", loginContent(result.error)));
        return;
      }
      response.writeHead(303, {
        location: result.location,
        "set-cookie": result.cookie,
      });
      response.end();
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/cart") {
      const { status, body } = addToCart(JSON.parse(await bodyOf(request)));
      response.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
      });
      response.end(JSON.stringify(body));
      return;
    }
    if (url.pathname === "/products.csv") {
      response.writeHead(200, {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="products.csv"',
      });
      response.end(productsCsv());
      return;
    }
    const render = routes.get(url.pathname);
    response.writeHead(render ? 200 : 404, headers);
    response.end(
      render
        ? render(url, memberOf(request))
        : page("ไม่พบหน้า", "", "<p>ไม่พบหน้านี้</p>"),
    );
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
