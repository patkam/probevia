import { findProduct, inLanguage } from "./products.mjs";
import { texts } from "./texts.mjs";

const escapeHtml = (value) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const otherLanguage = {
  th: { language: "en", label: "English" },
  en: { language: "th", label: "ไทย" },
};

const prefixOf = (language) => (language === "th" ? "" : `/${language}`);

function layout({ language, path, query = "" }, title, content) {
  const text = texts[language];
  const prefix = prefixOf(language);
  const other = otherLanguage[language];
  const data = JSON.stringify({ language, texts: text });
  return `<!doctype html>
<html lang="${language}">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title><link rel="stylesheet" href="/shop.css"></head>
<body>
<header>
  <h1>${text.shop}</h1>
  <form action="${prefix}/search">
    <input type="search" name="q" placeholder="${text.searchFor}" data-testid="search-input" value="${escapeHtml(query)}">
    <button class="search">${text.search}</button>
  </form>
  <nav>
    <a href="${prefix}/cart">${text.cart}</a>
    <a href="${prefix}/contact">${text.contact}</a>
    <a href="${prefixOf(other.language)}${escapeHtml(path)}">${other.label}</a>
  </nav>
</header>
<main>${content}</main>
<p role="status"></p>
<script type="application/json" id="shop-data">${data}</script>
<script src="/shop.js"></script>
</body>
</html>`;
}

function homePage(view) {
  const text = texts[view.language];
  return layout(
    view,
    text.shop,
    `<p>${text.hint}</p>
<p><a href="/products.csv" download>${text.download}</a></p>
<aside id="welcome" hidden>${text.welcome} <button>${text.understood}</button></aside>`,
  );
}

function searchPage(view) {
  const text = texts[view.language];
  return layout(
    view,
    text.results,
    `<h2>${text.results}</h2>
<form id="filter">
  <label>${text.maxPrice} <input id="max-price" type="number" min="0"></label>
  <button>${text.filter}</button>
</form>
<div id="results">${text.loading}</div>`,
  );
}

function productPage(view, id) {
  const product = findProduct(id);
  if (!product) return undefined;
  const text = texts[view.language];
  const { name, detail, price } = inLanguage(product, view.language);
  return layout(
    view,
    name,
    `<h2>${escapeHtml(name)}</h2>
<p data-testid="detail">${escapeHtml(detail)}</p>
<p data-testid="price">${price} ${text.currency}</p>
<button data-add="${id}">${text.addToCart}</button>`,
  );
}

function cartPage(view) {
  const text = texts[view.language];
  return layout(
    view,
    text.cart,
    `<h2>${text.cart}</h2><div id="cart">${text.loading}</div>`,
  );
}

export function loginPage(view, error = "") {
  const text = texts[view.language];
  const prefix = prefixOf(view.language);
  return layout(
    view,
    text.login,
    `<h2>${text.login}</h2>
<p role="alert">${escapeHtml(error)}</p>
<form method="post" action="${prefix}/login">
  <label>${text.email} <input name="email" type="email"></label>
  <label>${text.password} <input name="password" type="password"></label>
  <button>${text.login}</button>
</form>`,
  );
}

function accountPage(view) {
  if (!view.member) return loginPage(view);
  const text = texts[view.language];
  return layout(
    view,
    text.account,
    `<h2>${text.account}</h2>
<p data-testid="email">${escapeHtml(view.member)}</p>
<form method="post" action="${prefixOf(view.language)}/logout"><button>${text.logout}</button></form>`,
  );
}

export function contactPage(view, sent = "") {
  const text = texts[view.language];
  const options = text.topics.map((topic) => `<option>${topic}</option>`);
  return layout(
    view,
    text.contact,
    `<h2>${text.contact}</h2>
<p><a href="${prefixOf(view.language)}/terms" target="_blank">${text.terms}</a></p>
<p data-testid="sent">${escapeHtml(sent)}</p>
<form method="post" action="${prefixOf(view.language)}/contact" enctype="multipart/form-data">
  <label>${text.topic} <select name="topic">${options.join("")}</select></label>
  <label>${text.message} <input name="message"></label>
  <label>${text.attachment} <input name="attachment" type="file"></label>
  <button>${text.send}</button>
</form>`,
  );
}

function termsPage(view) {
  const text = texts[view.language];
  return layout(
    view,
    text.terms,
    `<h2>${text.terms}</h2><p>${text.termsDetail}</p>`,
  );
}

const pages = new Map([
  ["/", homePage],
  ["/search", searchPage],
  ["/cart", cartPage],
  ["/login", (view) => loginPage(view)],
  ["/account", accountPage],
  ["/contact", (view) => contactPage(view)],
  ["/terms", termsPage],
]);

export function renderPage(view) {
  const [, product] = /^\/products\/([\w-]+)$/.exec(view.path) ?? [];
  const html = product
    ? productPage(view, product)
    : pages.get(view.path)?.(view);
  if (html) return { status: 200, html };
  const { notFound } = texts[view.language];
  return { status: 404, html: layout(view, notFound, `<p>${notFound}</p>`) };
}
