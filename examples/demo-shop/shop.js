const { language, texts } = JSON.parse(
  document.querySelector("#shop-data").textContent,
);
const prefix = language === "th" ? "" : `/${language}`;
const statusLine = document.querySelector("[role=status]");

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, value);
  }
  node.append(...children);
  return node;
}

async function callApi(path, { method = "GET", query = {}, body } = {}) {
  const search = new URLSearchParams({ ...query, language });
  const response = await fetch(`${path}?${search}`, {
    method,
    ...(body
      ? {
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  return response.json();
}

function cartId() {
  const id = localStorage.getItem("cart_id") ?? `cart-${crypto.randomUUID()}`;
  localStorage.setItem("cart_id", id);
  return id;
}

function price(product) {
  return element(
    "span",
    { class: "price" },
    `${product.price} ${texts.currency}`,
  );
}

function resultCard(product) {
  const link = element(
    "a",
    { class: "name", href: `${prefix}/products/${product.id}` },
    product.name,
  );
  const button = element("button", { "data-add": product.id }, texts.addToCart);
  return element(
    "li",
    { class: "card", "data-testid": "product-card" },
    link,
    " ",
    price(product),
    " ",
    button,
  );
}

async function showResults(results) {
  const query = new URLSearchParams(location.search).get("q") ?? "";
  const maxPrice = document.querySelector("#max-price").value;
  const { products } = await callApi("/api/products", {
    query: { q: query, ...(maxPrice ? { maxPrice } : {}) },
  });
  results.replaceChildren(
    products.length > 0
      ? element("ul", { class: "results" }, ...products.map(resultCard))
      : element("p", {}, texts.noResults),
  );
}

function cartRow(product) {
  const button = element("button", { "data-remove": product.id }, texts.remove);
  return element(
    "li",
    { "data-testid": "cart-item" },
    element("span", { class: "name" }, product.name),
    " ",
    price(product),
    " ",
    button,
  );
}

function showCart(cart, items) {
  cart.replaceChildren(
    items.length > 0
      ? element(
          "div",
          {},
          element("ul", {}, ...items.map(cartRow)),
          element("button", { "data-clear": "" }, texts.clearCart),
        )
      : element("p", {}, texts.emptyCart),
  );
}

const results = document.querySelector("#results");
if (results) {
  showResults(results);
  document.querySelector("#filter").addEventListener("submit", (event) => {
    event.preventDefault();
    showResults(results);
  });
}

const cart = document.querySelector("#cart");
if (cart) {
  callApi("/api/cart", { query: { cart: cartId() } }).then(({ items }) =>
    showCart(cart, items),
  );
}

document.addEventListener("click", async ({ target }) => {
  const { add, remove, clear } = target.dataset;
  if (add) {
    const { message } = await callApi("/api/cart", {
      method: "POST",
      body: { cart: cartId(), product: add },
    });
    statusLine.textContent = message;
  }
  if (remove || (clear !== undefined && confirm(texts.confirmClear))) {
    const { items } = await callApi("/api/cart", {
      method: "DELETE",
      body: { cart: cartId(), product: remove },
    });
    showCart(cart, items);
  }
});

const welcome = document.querySelector("#welcome");
if (welcome) {
  welcome.hidden = localStorage.getItem("welcome_seen") === "yes";
  welcome.querySelector("button").addEventListener("click", () => {
    localStorage.setItem("welcome_seen", "yes");
    welcome.hidden = true;
  });
}
