import { cartCount } from "./cart.js";

// The page refuses to run inside another site's frame.
if (window.top !== window.self) {
  document.documentElement.replaceChildren();
  throw new Error("framing is not allowed");
}

/**
 * Builds an element. Text always goes in as text, never as HTML, so nothing a customer
 * types can run as code on another person's screen.
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "class") el.className = value;
    else if (key === "value" || key === "checked" || key === "disabled" || key === "open" || key === "selected") el[key] = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  el.append(...children.flat(Infinity).filter((child) => child != null && child !== false));
  return el;
}

export const $ = (selector) => document.querySelector(selector);

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const money = (cents) => dollars.format(cents / 100);
export const day = (value) => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
export const moment = (value) => new Date(value).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const fileSize = (bytes) => bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
export const carName = (car) => car?.make ? `${car.model_year} ${car.make} ${car.model}` : "Vehicle not recorded";
export const optionText = (options) => options.map((o) => `${o.group}: ${o.label}`).join(", ");

export const PAYMENT = {
  pending: ["Not paid", ""], processing: ["Payment processing", "now"], paid: ["Paid", "good"],
  partially_refunded: ["Partly refunded", ""], refunded: ["Refunded", ""], disputed: ["Payment disputed", "act"], canceled: ["Canceled", ""],
};
export const FULFILLMENT = {
  unfulfilled: ["Not shipped yet", ""], processing: ["Being prepared", "now"], shipped: ["Shipped", "good"], delivered: ["Delivered", "good"], canceled: ["Canceled", ""],
};
export const JOB = {
  awaiting_file: ["Needs your file", "act"], queued: ["In the queue", ""], in_progress: ["Being tuned", "now"], revision_ready: ["Revision ready", "good"],
  awaiting_log: ["Needs a new log", "act"], completed: ["Complete", "good"], canceled: ["Canceled", ""],
};
export const REQUEST = { open: ["Open", "now"], answered: ["Answered", "good"], closed: ["Closed", ""] };
export const tag = (map, status) => {
  const [label, tone] = map[status] ?? [status, ""];
  return h("span", { class: `tag ${tone}` }, label);
};

export function field(label, input, hint) {
  const id = `f${field.next = (field.next ?? 0) + 1}`;
  input.id = id;
  return h("div", { class: "field" }, h("label", { for: id }, label), input, hint && h("p", { class: "small soft" }, hint));
}

/** Runs an action for a button or form, with the control locked and any error shown beside it. */
export async function attempt(control, output, action) {
  output.className = "message bad";
  output.setAttribute("role", "alert");
  output.replaceChildren();
  control.disabled = true;
  try {
    return await action();
  } catch (error) {
    output.replaceChildren(error?.message || "Something went wrong. Try again.");
  } finally {
    control.disabled = false;
  }
}

export function form(props, submitLabel, action, ...children) {
  const output = h("p", { class: "message bad" });
  const button = h("button", { type: "submit" }, submitLabel);
  return h("form", {
    ...props,
    onsubmit: (event) => {
      event.preventDefault();
      if (!button.disabled) attempt(button, output, () => action(event.currentTarget));
    },
  }, children, output, button);
}

/** Tabs driven by the address, so each section can be linked and the back button works. */
export function tabs(sections, fallback) {
  const show = async () => {
    const name = sections[location.hash.slice(1)] ? location.hash.slice(1) : fallback;
    $("#tabs").replaceChildren(...Object.entries(sections).map(([key, [label]]) =>
      h("a", { href: `#${key}`, "aria-current": key === name && "page" }, label)));
    const panel = h("div", { id: "panel" }, h("p", { class: "soft" }, "Loading…"));
    $("#panel").replaceWith(panel);
    try {
      const content = await sections[name][1]();
      panel.replaceChildren(...[content].flat());
    } catch (error) {
      panel.replaceChildren(h("p", { class: "message bad", role: "alert" }, error.message));
    }
  };
  window.addEventListener("hashchange", show);
  return show;
}

// The host serves "shop.html" as "/shop", so the ending is ignored when marking the current page.
const page = location.pathname.split("/").pop().replace(/\.html$/, "");
const link = (href, label) => h("a", { href: `/${href}`, "aria-current": href === `${page}.html` && "page" }, label);

export function drawChrome() {
  const count = cartCount();
  $("#site-header").replaceChildren(h("div", { class: "wrap bar" },
    h("a", { class: "brand", href: "/" }, "6.1HELLCAT"),
    h("nav", { "aria-label": "Main" }, link("shop.html", "Shop"), link("portal.html", "Account"), link("cart.html", count ? `Cart (${count})` : "Cart"))));
  $("#site-footer").replaceChildren(h("div", { class: "wrap row between" },
    h("nav", { "aria-label": "Footer" }, link("terms.html", "Terms"), link("privacy.html", "Privacy"),
      h("a", { href: "https://www.instagram.com/6.1hellcat/", rel: "noopener noreferrer" }, "Instagram")),
    h("span", { class: "soft" }, `© ${new Date().getFullYear()} 6.1HELLCAT`)));
}
drawChrome();
