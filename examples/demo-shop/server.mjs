import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { contactPage, loginPage, renderPage } from "./pages.mjs";
import {
  findProduct,
  inLanguage,
  productsCsv,
  searchProducts,
} from "./products.mjs";
import { texts } from "./texts.mjs";

const script = readFileSync(new URL("shop.js", import.meta.url));
const styles = readFileSync(new URL("shop.css", import.meta.url));
const demoPassword = "demo-shop";
const resultsDelayMs = 300;

async function bodyOf(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString();
}

function send(response, status, type, body, headers = {}) {
  response.writeHead(status, {
    "content-type": `${type}; charset=utf-8`,
    ...headers,
  });
  response.end(body);
}

const sendHtml = (response, status, html) =>
  send(response, status, "text/html", html);

const sendJson = (response, status, value) =>
  send(response, status, "application/json", JSON.stringify(value));

function memberOf(request) {
  const session = /(?:^|; )member=([^;]*)/.exec(request.headers.cookie ?? "");
  return session ? decodeURIComponent(session[1]) : "";
}

function viewOf(request, url) {
  const [, language, rest] = /^\/(en)(\/.*)?$/.exec(url.pathname) ?? [];
  return {
    language: language ?? "th",
    path: language ? (rest ?? "/") : url.pathname,
    query: url.searchParams.get("q") ?? "",
    member: memberOf(request),
  };
}

async function handleForm(request, response, view) {
  const prefix = view.language === "th" ? "" : `/${view.language}`;
  const redirect = (path, cookie) => {
    response.writeHead(303, {
      location: `${prefix}${path}`,
      "set-cookie": cookie,
    });
    response.end();
  };
  if (view.path === "/logout") {
    redirect("/login", "member=; Path=/; Max-Age=0");
    return;
  }
  const form = new URLSearchParams(await bodyOf(request));
  const email = form.get("email");
  if (email && form.get("password") === demoPassword) {
    const member = encodeURIComponent(email);
    redirect("/account", `member=${member}; Path=/; HttpOnly`);
    return;
  }
  sendHtml(response, 401, loginPage(view, texts[view.language].wrongLogin));
}

async function handleCart(request, url, carts, language) {
  const { cart, product } =
    request.method === "GET"
      ? { cart: url.searchParams.get("cart") }
      : JSON.parse(await bodyOf(request));
  const text = texts[language];
  const ids = carts.get(cart) ?? [];
  const answer = (status, items, message) => ({
    status,
    body: {
      items: items.map((id) => inLanguage(findProduct(id), language)),
      message,
    },
  });
  if (request.method === "GET") return answer(200, ids, "");
  if (request.method === "DELETE") {
    const left = product ? ids.filter((id) => id !== product) : [];
    carts.set(cart, left);
    return answer(200, left, "");
  }
  const found = findProduct(product);
  if (!found) return answer(404, ids, text.noResults);
  if (found.soldOut) return answer(409, ids, text.soldOut);
  carts.set(cart, [...ids, product]);
  return answer(200, [...ids, product], text.added);
}

export async function startShop(port = 0) {
  const carts = new Map();
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    const view = viewOf(request, url);
    const language = url.searchParams.get("language") === "en" ? "en" : "th";
    if (url.pathname === "/shop.js") {
      send(response, 200, "text/javascript", script);
    } else if (url.pathname === "/shop.css") {
      send(response, 200, "text/css", styles);
    } else if (url.pathname === "/products.csv") {
      send(response, 200, "text/csv", productsCsv(), {
        "content-disposition": 'attachment; filename="products.csv"',
      });
    } else if (url.pathname === "/api/products") {
      const maxPrice = Number(url.searchParams.get("maxPrice") ?? Infinity);
      const found = searchProducts({ query: view.query, maxPrice, language });
      setTimeout(
        () => sendJson(response, 200, { products: found }),
        resultsDelayMs,
      );
    } else if (url.pathname === "/api/cart") {
      const { status, body } = await handleCart(request, url, carts, language);
      sendJson(response, status, body);
    } else if (request.method === "POST" && view.path === "/contact") {
      await bodyOf(request);
      const { thanks } = texts[view.language];
      sendHtml(response, 200, contactPage(view, thanks));
    } else if (
      request.method === "POST" &&
      ["/login", "/logout"].includes(view.path)
    ) {
      await handleForm(request, response, view);
    } else {
      const { status, html } = renderPage(view);
      sendHtml(response, status, html);
    }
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
