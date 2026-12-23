import { imageUrl } from "./api.js";
import { h, money } from "./ui.js";

export const picture = (product) => h("div", { class: "picture" },
  product.image_path ? h("img", { src: imageUrl(product.image_path), alt: "", loading: "lazy" }) : h("span", { class: "small" }, "Photo to come"));

export const card = (product) => h("a", { class: "product", href: `product.html?item=${encodeURIComponent(product.slug)}` },
  picture(product),
  h("div", {}, h("h3", {}, product.title), h("p", {}, product.summary),
    h("strong", { class: "num" }, product.option_groups.length ? `From ${money(fromPrice(product))}` : money(product.price_cents))));

/** The lowest price a customer can actually pay, counting required choices. */
function fromPrice(product) {
  return product.option_groups.filter((group) => group.required).reduce((total, group) => {
    const prices = group.options.filter((o) => o.active).map((o) => o.price_delta_cents);
    return total + (prices.length ? Math.min(...prices) : 0);
  }, product.price_cents);
}

export async function fill(target, load) {
  try {
    const products = await load();
    target.replaceChildren(...(products.length ? products.map(card) : [h("p", { class: "empty" }, "Nothing is listed here yet.")]));
  } catch (error) {
    target.replaceChildren(h("p", { class: "empty" }, error.message));
  }
}
