import { catalog } from "./api.js";
import { addToCart } from "./cart.js";
import { picture } from "./products.js";
import { $, drawChrome, field, form, h, money } from "./ui.js";

const slug = new URLSearchParams(location.search).get("item");
const target = $("#product");

try {
  const product = (await catalog()).find((p) => p.active && p.slug === slug);
  if (product) show(product);
  else target.append(h("h1", {}, "That item isn't available"), h("p", {}, h("a", { class: "button", href: "shop.html" }, "Go to the shop")));
} catch (error) {
  target.append(h("p", { class: "empty" }, error.message));
}

function show(product) {
  document.title = `${product.title} | 6.1HELLCAT`;
  const tune = product.kind === "tune";
  const soldOut = product.stock === 0;
  const price = h("p", { class: "price", "aria-live": "polite" });
  const quantity = h("input", { type: "number", min: 1, max: Math.min(10, product.stock ?? 10), value: 1, required: true });
  const added = h("p", { class: "message", role: "status" });
  const chosen = () => [...buy.querySelectorAll("fieldset input:checked")].map((input) => input.value);
  const update = () => {
    const ids = chosen();
    const options = product.option_groups.flatMap((g) => g.options).filter((o) => ids.includes(o.id));
    price.textContent = money(product.price_cents + options.reduce((sum, o) => sum + o.price_delta_cents, 0));
  };

  const groups = product.option_groups.map((group) => h("fieldset", {},
    h("legend", {}, group.name, group.required ? "" : " (optional)"),
    !group.required && !group.multiple && choice(group, { id: "", label: "None", price_delta_cents: 0 }, true),
    group.options.filter((o) => o.active).map((option) => choice(group, option))));

  const buy = form({ onchange: update }, soldOut ? "Sold out" : "Add to cart", () => {
    addToCart(product.id, chosen().filter(Boolean), tune ? 1 : Number(quantity.value), tune);
    drawChrome();
    added.replaceChildren("Added. ", h("a", { href: "cart.html" }, "Go to your cart"));
  }, groups, !tune && field("Quantity", quantity));
  if (soldOut) buy.querySelector("button").disabled = true;

  target.append(h("div", { class: "detail" }, picture(product), h("div", {},
    h("h1", {}, product.title), price,
    product.summary && h("p", {}, product.summary),
    buy, added,
    tune && h("p", { class: "small soft" }, product.requires_upload
      ? "You'll choose your car in the cart, and upload your files from your account once you've paid."
      : "You'll choose your car in the cart."),
    !tune && h("p", { class: "small soft" }, product.shipping_cents ? `Shipping is ${money(product.shipping_cents)} each.` : "Ships free."),
    product.description && h("p", { class: "description" }, product.description))));
  update();
}

function choice(group, option, checked) {
  return h("label", { class: "choice" },
    h("input", { type: group.multiple ? "checkbox" : "radio", name: group.id, value: option.id, required: group.required && !group.multiple, checked }),
    h("span", {}, option.label),
    h("span", { class: "num soft" }, option.price_delta_cents ? `${option.price_delta_cents > 0 ? "+" : "−"}${money(Math.abs(option.price_delta_cents))}` : ""));
}
