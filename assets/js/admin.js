import { ask, call, catalog, db, downloadTuneFile, imageUrl, requireSignIn, signOut, uploadTuneFile } from "./api.js";
import { $, attempt, carName, day, field, fileSize, form, FULFILLMENT, h, JOB, moment, money, optionText, PAYMENT, REQUEST, tabs, tag } from "./ui.js";

// This page is only a layout. The database refuses staff data to anyone who isn't staff
// with a passed authenticator check, whatever this script does.
const me = await requireSignIn("admin").catch((error) => {
  $("#panel").append(h("p", { class: "empty" }, error.message));
  throw error;
});
const show = tabs({ tunes: ["Tunes", tunes], orders: ["Orders", orders], requests: ["Requests", requests], products: ["Products", products], activity: ["Activity", activity] }, "tunes");

const LIMIT = 100;
async function customers(rows) {
  const people = await ask(db.rpc("admin_customers", { p_ids: [...new Set(rows.map((r) => r.user_id).filter(Boolean))] }));
  const byId = new Map(people.map((p) => [p.id, p]));
  return (id) => { const p = byId.get(id); return p ? (p.full_name ? `${p.full_name}, ${p.email}` : p.email) : "Deleted account"; };
}
const pick = (map, current, keys = Object.keys(map)) => h("select", {}, keys.map((key) => h("option", { value: key, selected: key === current }, map[key][0])));
const facts = (pairs) => h("dl", { class: "facts" }, pairs.filter(([, value]) => value).map(([key, value]) => [h("dt", {}, key), h("dd", {}, value)]));

async function tunes() {
  const list = await ask(db.from("tune_jobs").select("id,user_id,title,options,vehicle,status,staff_note,updated_at,orders(number,payment_status),tune_files(id,kind,revision,file_name,size_bytes,sha256,note,ready,created_at)").order("updated_at", { ascending: false }).order("created_at", { referencedTable: "tune_files", ascending: false }).limit(LIMIT));
  if (!list.length) return h("p", { class: "empty" }, "No tune orders yet.");
  const who = await customers(list);
  const waiting = ["queued", "in_progress"];
  list.sort((a, b) => waiting.includes(b.status) - waiting.includes(a.status));
  return list.map((job) => {
    const car = job.vehicle, output = h("p", { class: "message bad" });
    const status = pick(JOB, job.status), message = h("textarea", { maxlength: 4000, value: job.staff_note ?? "" });
    const file = h("input", { type: "file", required: true }), notes = h("textarea", { maxlength: 4000 });
    return h("details", { class: "card" },
      h("summary", {}, h("span", { class: "row between" }, h("strong", {}, job.title), h("span", {}, carName(car)), h("span", { class: "soft" }, moment(job.updated_at)), tag(JOB, job.status))),
      facts([["Customer", who(job.user_id)], ["Order", job.orders.number], ["Payment", PAYMENT[job.orders.payment_status][0]], ["Options", optionText(job.options)], ["VIN", car.vin], ["Engine", car.engine], ["Transmission", car.transmission], ["ECU", car.ecu], ["Fuel", car.fuel], ["Notes", car.notes]]),
      h("h3", {}, "Modifications"), car.mods?.length ? h("ul", { class: "lines" }, car.mods.map((m) => h("li", {}, h("span", {}, h("strong", {}, m.part), ` ${m.category}`, m.details && `. ${m.details}`)))) : h("p", { class: "soft" }, "None listed."),
      h("h3", {}, "Files"), job.tune_files.length ? h("ul", { class: "lines" }, job.tune_files.map((f) => h("li", {},
        h("div", {}, h("strong", {}, f.revision ? `Revision ${f.revision}: ` : "From customer: "), f.file_name, h("div", { class: "small soft" }, `${moment(f.created_at)}, ${fileSize(f.size_bytes)}`), f.note && h("p", { class: "note" }, f.note), h("div", { class: "hash" }, `SHA-256 ${f.sha256}`)),
        f.ready ? h("button", { class: "quiet compact", type: "button", onclick: (e) => attempt(e.target, output, () => downloadTuneFile(f.id, true)) }, "Download") : h("span", { class: "soft" }, "Upload not finished")))) : h("p", { class: "soft" }, "None yet."), output,
      form({}, "Upload revision", async () => { await uploadTuneFile(job.id, file.files[0], notes.value, true); await show(); },
        h("h3", {}, "New revision"), field("Tune file", file), field("Notes for the customer", notes, "Uploading marks the tune as ready and notifies the customer.")),
      h("hr"),
      form({}, "Save status", async () => { await ask(db.rpc("admin_set_job", { p_job: job.id, p_status: status.value, p_note: message.value })); await show(); },
        field("Status", status), field("Message to the customer", message)));
  });
}

async function orders() {
  const list = await ask(db.from("orders").select("id,user_id,number,payment_status,fulfillment_status,total_cents,carrier,tracking_number,created_at,order_items(id,title,options,quantity,kind)").order("created_at", { ascending: false }).limit(LIMIT));
  if (!list.length) return h("p", { class: "empty" }, "No orders yet.");
  const who = await customers(list);
  return list.map((order) => {
    const ships = !["not_required", "canceled"].includes(order.fulfillment_status) && ["paid", "partially_refunded"].includes(order.payment_status);
    const status = pick(FULFILLMENT, order.fulfillment_status, ["unfulfilled", "processing", "shipped", "delivered"]);
    const carrier = h("input", { maxlength: 40, value: order.carrier ?? "" }), tracking = h("input", { maxlength: 60, pattern: "[A-Za-z0-9 \\-]{4,60}", value: order.tracking_number ?? "" });
    const output = h("p", { class: "message bad" });
    const address = h("div", {}, h("button", {
      class: "quiet compact", type: "button",
      onclick: (e) => attempt(e.target, output, async () => {
        const { shipping } = await call("private-data", { action: "shipping", order_id: order.id });
        const a = shipping?.address;
        address.replaceChildren(h("p", { class: "description" }, a ? [shipping.name, a.line1, a.line2, `${a.city}, ${a.state} ${a.postal_code}`, a.country, shipping.phone].filter(Boolean).join("\n") : "No address on file."));
      }),
    }, "Show shipping address"), h("p", { class: "small soft" }, "Each look is recorded in Activity."), output);
    return h("details", { class: "card" },
      h("summary", {}, h("span", { class: "row between" }, h("strong", {}, order.number), h("span", { class: "soft" }, day(order.created_at)), tag(PAYMENT, order.payment_status), order.fulfillment_status !== "not_required" && tag(FULFILLMENT, order.fulfillment_status), h("strong", { class: "num" }, money(order.total_cents)))),
      facts([["Customer", who(order.user_id)]]),
      h("ul", { class: "lines" }, order.order_items.map((item) => h("li", {}, h("span", {}, `${item.quantity} × ${item.title}`, item.options.length > 0 && h("span", { class: "soft small" }, ` (${optionText(item.options)})`))))),
      ships && [address, form({}, "Save shipping", async () => {
        await ask(db.rpc("admin_set_fulfillment", { p_order: order.id, p_status: status.value, p_carrier: carrier.value, p_tracking: tracking.value }));
        await show();
      }, h("div", { class: "fields" }, field("Status", status), field("Carrier", carrier), field("Tracking number", tracking)))]);
  });
}

async function requests() {
  const list = await ask(db.from("requests").select("id,user_id,subject,status,updated_at,orders(number),request_messages(id,from_staff,body,created_at)").order("updated_at", { ascending: false }).order("created_at", { referencedTable: "request_messages" }).limit(LIMIT));
  if (!list.length) return h("p", { class: "empty" }, "No customer requests yet.");
  const who = await customers(list);
  list.sort((a, b) => (b.status === "open") - (a.status === "open"));
  return list.map((request) => {
    const reply = h("textarea", { maxlength: 5000, required: true }), output = h("p", { class: "message bad" });
    return h("details", { class: "card" },
      h("summary", {}, h("span", { class: "row between" }, h("strong", {}, request.subject), h("span", { class: "soft" }, moment(request.updated_at)), tag(REQUEST, request.status))),
      facts([["Customer", who(request.user_id)], ["Order", request.orders?.number]]),
      h("ul", { class: "talk" }, request.request_messages.map((m) => h("li", { class: m.from_staff && "staff" }, h("strong", { class: "small" }, m.from_staff ? "6.1HELLCAT" : "Customer"), "\n", m.body))),
      form({}, "Send reply", async () => { await ask(db.rpc("reply_request", { p_request: request.id, p_body: reply.value })); await show(); }, field("Reply", reply)),
      output, request.status !== "closed" && h("button", { class: "quiet compact", type: "button", onclick: (e) => attempt(e.target, output, async () => { await ask(db.rpc("admin_close_request", { p_request: request.id })); await show(); }) }, "Close request"));
  });
}

async function products() {
  const list = await catalog();
  return [
    ...list.map((product) => h("details", { class: "card" },
      h("summary", {}, h("span", { class: "row between" }, h("strong", {}, product.title), h("span", { class: "soft" }, product.kind === "tune" ? "Tune" : "Part"), h("span", { class: "tag " + (product.active ? "good" : "") }, product.active ? "In the shop" : "Hidden"), h("strong", { class: "num" }, money(product.price_cents)))),
      productForm(product))),
    h("details", { class: "card", open: !list.length }, h("summary", {}, h("strong", {}, "Add a product")), productForm(null)),
  ];
}

const cents = (input) => {
  const value = Math.round(Number(input.value || 0) * 100);
  if (!Number.isFinite(value)) throw new Error("Check the prices.");
  return value;
};
const price = (value, props = {}) => h("input", { type: "number", step: "0.01", value: (value / 100).toFixed(2), ...props });

function productForm(product) {
  const p = product ?? { kind: "physical", price_cents: 0, shipping_cents: 0, option_groups: [], sort: 0 };
  const title = h("input", { maxlength: 120, required: true, value: p.title ?? "" });
  const slug = h("input", { maxlength: 80, required: true, pattern: "[a-z0-9]+(-[a-z0-9]+)*", value: p.slug ?? "" });
  if (!product) title.addEventListener("input", () => { slug.value = title.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80).replace(/-$/, ""); });
  const kind = h("select", {}, h("option", { value: "physical", selected: p.kind === "physical" }, "Part (ships)"), h("option", { value: "tune", selected: p.kind === "tune" }, "Tune or service"));
  const summary = h("input", { maxlength: 240, value: p.summary ?? "" }), description = h("textarea", { maxlength: 8000, value: p.description ?? "" });
  const base = price(p.price_cents, { min: 0, required: true }), shipping = price(p.shipping_cents, { min: 0 });
  const stock = h("input", { type: "number", min: 0, step: 1, value: p.stock ?? "" }), sort = h("input", { type: "number", step: 1, value: p.sort });
  const upload = h("input", { type: "checkbox", checked: p.requires_upload }), active = h("input", { type: "checkbox", checked: p.active });
  const image = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/avif" });

  const groups = [];
  const groupBox = h("div", {});
  const addGroup = (g = { id: crypto.randomUUID(), name: "", required: false, multiple: false, options: [] }) => {
    const entry = { id: g.id, name: h("input", { maxlength: 80, required: true, value: g.name }), required: h("input", { type: "checkbox", checked: g.required }), multiple: h("input", { type: "checkbox", checked: g.multiple }), options: [] };
    const optionBox = h("div", {});
    const addOption = (o = { id: crypto.randomUUID(), label: "", price_delta_cents: 0 }) => {
      const option = { id: o.id, label: h("input", { maxlength: 120, required: true, placeholder: "Choice", "aria-label": "Choice", value: o.label }), delta: price(o.price_delta_cents, { "aria-label": "Price change" }) };
      entry.options.push(option);
      const line = h("div", { class: "option-row" }, option.label, option.delta, h("button", { class: "quiet compact", type: "button", onclick: () => { entry.options.splice(entry.options.indexOf(option), 1); line.remove(); } }, "Remove"));
      optionBox.append(line);
    };
    g.options.forEach(addOption);
    if (!g.options.length) addOption();
    groups.push(entry);
    const card = h("div", { class: "card" }, field("Modifier name", entry.name, "For example: Fuel, Pulley size, Add-ons."),
      h("div", { class: "row field" }, h("label", { class: "check" }, entry.required, "Customer must choose"), h("label", { class: "check" }, entry.multiple, "Allow more than one")),
      h("p", { class: "label" }, "Choices and price change ($)"), optionBox,
      h("div", { class: "actions" }, h("button", { class: "quiet compact", type: "button", onclick: () => addOption() }, "Add choice"), h("button", { class: "quiet compact", type: "button", onclick: () => { groups.splice(groups.indexOf(entry), 1); card.remove(); } }, "Remove modifier")));
    groupBox.append(card);
  };
  p.option_groups.forEach(addGroup);

  return form({}, product ? "Save product" : "Add product", async () => {
    const tune = kind.value === "tune", id = product?.id ?? crypto.randomUUID();
    let image_path = p.image_path ?? null;
    const picture = image.files[0];
    if (picture) {
      if (picture.size > 5 * 1024 * 1024) throw new Error("Photos can be up to 5 MB.");
      image_path = `${crypto.randomUUID()}.${picture.type.split("/")[1]}`;
      await ask(db.storage.from("product-images").upload(image_path, picture, { contentType: picture.type }));
    }
    const row = {
      id, title: title.value.trim(), slug: slug.value, kind: kind.value, summary: summary.value.trim() || null, description: description.value.trim() || null,
      price_cents: cents(base), shipping_cents: tune ? 0 : cents(shipping), sort: Number(sort.value || 0), requires_upload: tune && upload.checked, active: false, image_path,
    };
    if (tune) row.stock = null;
    else if (stock.value !== String(p.stock ?? "")) row.stock = stock.value === "" ? null : Number(stock.value); // untouched stock keeps counting sales
    const groupRows = groups.map((g, i) => ({ id: g.id, product_id: id, name: g.name.value.trim(), required: g.required.checked, multiple: g.multiple.checked, sort: i }));
    const optionRows = groups.flatMap((g) => g.options.map((o, i) => ({ id: o.id, group_id: g.id, label: o.label.value.trim(), price_delta_cents: cents(o.delta), sort: i })));
    if (groups.some((g) => !g.options.length)) throw new Error("Each modifier needs at least one choice.");

    // Hidden while its modifiers are being saved, so nobody can order a half-edited product.
    await ask(product ? db.from("products").update(row).eq("id", id) : db.from("products").insert(row));
    if (groupRows.length) await ask(db.from("option_groups").upsert(groupRows));
    if (optionRows.length) await ask(db.from("options").upsert(optionRows));
    const goneGroups = p.option_groups.filter((g) => !groupRows.some((r) => r.id === g.id)).map((g) => g.id);
    const goneOptions = p.option_groups.flatMap((g) => g.options).filter((o) => !optionRows.some((r) => r.id === o.id)).map((o) => o.id);
    if (goneOptions.length) await ask(db.from("options").delete().in("id", goneOptions));
    if (goneGroups.length) await ask(db.from("option_groups").delete().in("id", goneGroups));
    if (active.checked) await ask(db.from("products").update({ active: true }).eq("id", id));
    await show();
  },
  h("div", { class: "fields" }, field("Title", title), field("Web address name", slug), field("Type", kind), field("Price ($)", base), field("Shipping each ($, parts only)", shipping), field("Stock (parts only)", stock, "Leave empty if you don't track it."), field("Position in the shop", sort)),
  field("Short summary", summary), field("Description", description),
  p.image_path && h("div", { class: "picture qr" }, h("img", { src: imageUrl(p.image_path), alt: "Current photo" })), field("Photo", image),
  h("div", { class: "row field" }, h("label", { class: "check" }, upload, "Needs a file from the customer (tunes only)"), h("label", { class: "check" }, active, "Show in the shop")),
  h("h3", {}, "Modifiers"), groupBox, h("p", {}, h("button", { class: "quiet compact", type: "button", onclick: () => addGroup() }, "Add modifier")));
}

async function activity() {
  const list = await ask(db.rpc("admin_audit"));
  return [h("p", { class: "soft" }, "The last 200 staff actions, file downloads and address views."),
    h("ul", { class: "lines" }, list.map((a) => h("li", {}, h("span", {}, h("strong", {}, a.action), h("span", { class: "hash" }, ` ${a.target ?? ""}`)), h("span", { class: "soft" }, `${a.actor}, ${moment(a.at)}`))))];
}

if (me.admin) await show();
else if (me.staff_expired) await signOut("admin"); // staff access needs a sign-in from the last 12 hours
else $("#panel").append(h("p", { class: "empty" }, "This account doesn't have staff access."));
