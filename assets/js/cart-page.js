import { access, ask, call, catalog, db } from "./api.js";
import { readCart, writeCart } from "./cart.js";
import { $, carName, drawChrome, field, form, h, money } from "./ui.js";

const TERMS_VERSION = "2026-12"; // must match the checkout function
const target = $("#cart");
let products, me, cars = [];

try {
  if (readCart().length) {
    [products, me] = await Promise.all([catalog(), access().catch(() => null)]);
    if (me?.user_id) cars = await ask(db.from("vehicles").select("id,model_year,make,model").eq("user_id", me.user_id).order("created_at"));
  }
  draw();
} catch (error) {
  target.replaceChildren(h("p", { class: "message bad", role: "alert" }, error.message));
}

function draw() {
  drawChrome();
  const items = readCart();
  if (!items.length) {
    target.replaceChildren(h("p", { class: "empty" }, "Your cart is empty."), h("a", { class: "button", href: "shop.html" }, "Go to the shop"));
    return;
  }
  const lines = items.map((item) => {
    const product = products.find((p) => p.active && p.id === item.product_id);
    const options = product?.option_groups.flatMap((g) => g.options.filter((o) => item.option_ids.includes(o.id)).map((o) => ({ ...o, group: g.name }))) ?? [];
    return { item, product, options, unit: product ? product.price_cents + options.reduce((sum, o) => sum + o.price_delta_cents, 0) : 0 };
  });
  const save = () => { writeCart(items); draw(); };
  const known = lines.filter((line) => line.product);
  const subtotal = known.reduce((sum, line) => sum + line.unit * line.item.quantity, 0);
  const shipping = known.reduce((sum, line) => sum + line.product.shipping_cents * line.item.quantity, 0);

  target.replaceChildren(h("div", { class: "cart-grid" },
    h("div", {}, lines.map((line) => row(line, items, save))),
    h("div", { class: "card" },
      h("dl", { class: "facts num" }, h("dt", {}, "Subtotal"), h("dd", {}, money(subtotal)), h("dt", {}, "Shipping"), h("dd", {}, money(shipping)), h("dt", {}, "Tax"), h("dd", {}, "Set at payment")),
      me?.user_id ? checkout(lines) : [h("p", {}, "Sign in to check out. We'll email you a code."), h("a", { class: "button", href: "login.html?next=cart" }, "Sign in")])));
}

function row({ item, product, options, unit }, items, save) {
  const remove = h("button", { class: "quiet compact", type: "button", onclick: () => { items.splice(items.indexOf(item), 1); save(); } }, "Remove");
  if (!product) return h("div", { class: "card row between" }, h("span", {}, "An item that's no longer sold"), remove);
  const tune = product.kind === "tune";
  const quantity = h("select", { onchange: (e) => { item.quantity = Number(e.target.value); save(); } },
    Array.from({ length: 10 }, (_, i) => h("option", { value: i + 1, selected: i + 1 === item.quantity }, String(i + 1))));
  const car = h("select", { onchange: (e) => { item.vehicle_id = e.target.value || undefined; writeCart(items); } },
    h("option", { value: "" }, "Choose a car"),
    cars.map((c) => h("option", { value: c.id, selected: c.id === item.vehicle_id }, carName(c))));
  return h("div", { class: "card" },
    h("div", { class: "row between" }, h("h3", {}, h("a", { href: `product.html?item=${encodeURIComponent(product.slug)}` }, product.title)), h("strong", { class: "num" }, money(unit * item.quantity))),
    options.length > 0 && h("p", { class: "soft" }, options.map((o) => `${o.group}: ${o.label}`).join(", ")),
    tune && me?.user_id && (cars.length ? field("Which car is this for?", car) : h("p", {}, h("a", { href: "portal.html#garage" }, "Add your car to the garage"), " so we know what we're tuning.")),
    h("div", { class: "row between" }, tune ? h("span") : field("Quantity", quantity), remove));
}

function checkout(lines) {
  const terms = h("input", { type: "checkbox", required: true });
  return form({}, "Pay with Stripe", async () => {
    if (lines.some((line) => !line.product)) throw new Error("Remove the item that's no longer sold.");
    if (lines.some((line) => line.product.kind === "tune" && !cars.some((c) => c.id === line.item.vehicle_id))) throw new Error("Choose a car for each tune.");
    const { url } = await call("checkout", { terms: TERMS_VERSION, items: lines.map((line) => line.item) });
    if (new URL(url).origin !== "https://checkout.stripe.com") throw new Error("The payment page address looks wrong, so we stopped. Contact us.");
    location.assign(url);
  }, h("label", { class: "check field" }, terms, h("span", {}, "I've read and accept the ", h("a", { href: "terms.html" }, "terms of sale"), ".")));
}
