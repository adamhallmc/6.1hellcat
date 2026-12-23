import { catalog } from "./api.js";
import { fill } from "./products.js";
import { $, h } from "./ui.js";

const kinds = { "": "Everything", tune: "Tunes", physical: "Parts" };
const asked = new URLSearchParams(location.search).get("kind") ?? "";
const kind = asked in kinds ? asked : "";
$("#filters").replaceChildren(...Object.entries(kinds).map(([key, label]) =>
  h("a", { href: key ? `shop.html?kind=${key}` : "shop.html", "aria-current": key === kind && "page" }, label)));
fill($("#products"), async () => (await catalog()).filter((p) => p.active && (!kind || p.kind === kind)));
