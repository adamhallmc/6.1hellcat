import { ask, call, db, downloadTuneFile, keepSignedIn, keptSignedIn, requireSignIn, signOut, uploadTuneFile } from "./api.js";
import { writeCart } from "./cart.js";
import { $, attempt, carName, day, drawChrome, field, fileSize, form, FULFILLMENT, h, JOB, moment, money, optionText, PAYMENT, REQUEST, tabs, tag } from "./ui.js";

const me = await requireSignIn("portal").catch((error) => {
  $("#panel").append(h("p", { class: "empty" }, error.message));
  throw error;
});
const mine = (query) => query.eq("user_id", me.user_id);
const show = tabs({
  orders: ["Orders", orders], tunes: ["Tunes", tunes], garage: ["Garage", garage],
  requests: ["Requests", requests], account: ["Account", account],
}, "orders");

const placed = new URLSearchParams(location.search).get("placed");
if (/^HC-[0-9A-F]{10}$/.test(placed ?? "")) {
  writeCart([]);
  drawChrome();
  $("#notice").replaceChildren(h("p", { class: "message" }, `Thanks. Order ${placed} is in. If it still says "Not paid", give the payment a minute to come through and reload.`));
}

async function orders() {
  const list = await ask(mine(db.from("orders").select("id,number,payment_status,fulfillment_status,subtotal_cents,shipping_cents,tax_cents,total_cents,carrier,tracking_number,created_at,order_items(id,title,options,quantity,unit_price_cents)")).neq("payment_status", "canceled").order("created_at", { ascending: false }));
  if (!list.length) return [h("p", { class: "empty" }, "No orders yet."), h("a", { class: "button", href: "shop.html" }, "Go to the shop")];
  return list.map((order) => h("details", { class: "card" },
    h("summary", {}, h("span", { class: "row between" }, h("strong", {}, order.number), h("span", { class: "soft" }, day(order.created_at)),
      tag(PAYMENT, order.payment_status), order.fulfillment_status !== "not_required" && tag(FULFILLMENT, order.fulfillment_status), h("strong", { class: "num" }, money(order.total_cents)))),
    h("ul", { class: "lines" }, order.order_items.map((item) => h("li", {},
      h("span", {}, `${item.quantity} × ${item.title}`, item.options.length > 0 && h("span", { class: "soft small" }, ` (${optionText(item.options)})`)),
      h("span", { class: "num" }, money(item.unit_price_cents * item.quantity))))),
    h("dl", { class: "facts num" }, h("dt", {}, "Shipping"), h("dd", {}, money(order.shipping_cents)), h("dt", {}, "Tax"), h("dd", {}, money(order.tax_cents)),
      order.tracking_number && [h("dt", {}, "Tracking"), h("dd", {}, `${order.carrier ?? ""} ${order.tracking_number}`)]),
    order.fulfillment_status !== "not_required" && order.payment_status !== "pending" && shippingButton(order.id)));
}

function shippingButton(orderId) {
  const output = h("p", { class: "message bad" });
  const box = h("div", {}, h("button", {
    class: "quiet compact", type: "button",
    onclick: (e) => attempt(e.target, output, async () => {
      const { shipping } = await call("private-data", { action: "shipping", order_id: orderId });
      const a = shipping?.address;
      box.replaceChildren(h("p", {}, a ? [shipping.name, a.line1, a.line2, `${a.city}, ${a.state} ${a.postal_code}`, a.country].filter(Boolean).join(", ") : "No address on file."));
    }),
  }, "Show shipping address"), output);
  return box;
}

async function tunes() {
  const list = await ask(mine(db.from("tune_jobs").select("id,title,options,vehicle,status,staff_note,created_at,orders(number,payment_status),tune_files(id,kind,revision,file_name,size_bytes,sha256,note,created_at)")).order("created_at", { ascending: false }).order("created_at", { referencedTable: "tune_files", ascending: false }));
  if (!list.length) return [h("p", { class: "empty" }, "No tunes yet. When you order one, its status, files and revisions show up here."), h("a", { class: "button", href: "shop.html?kind=tune" }, "Shop tunes")];
  return list.map((job) => {
    const open = !["completed", "canceled"].includes(job.status) && ["paid", "partially_refunded"].includes(job.orders.payment_status);
    const revisions = job.tune_files.filter((f) => f.kind === "revision");
    const uploads = job.tune_files.filter((f) => f.kind === "customer_upload");
    return h("details", { class: "card", open: open },
      h("summary", {}, h("span", { class: "row between" }, h("strong", {}, job.title), h("span", { class: "soft" }, carName(job.vehicle)), tag(JOB, job.status))),
      h("p", { class: "soft" }, `Order ${job.orders.number}. ${optionText(job.options)}`),
      job.staff_note && [h("h3", {}, "From your tuner"), h("p", { class: "note" }, job.staff_note)],
      h("h3", {}, "Revisions"), fileList(revisions, "Your first revision will show up here."),
      h("h3", {}, "Files you sent"), fileList(uploads, "Nothing sent yet."),
      open && uploadForm(job.id));
  });
}

function fileList(files, empty) {
  if (!files.length) return h("p", { class: "soft" }, empty);
  return h("ul", { class: "lines" }, files.map((file) => {
    const output = h("p", { class: "message bad" });
    return h("li", {}, h("div", {}, h("strong", {}, file.revision ? `Revision ${file.revision}: ` : ""), file.file_name,
      h("div", { class: "small soft" }, `${moment(file.created_at)}, ${fileSize(file.size_bytes)}`),
      file.note && h("p", { class: "note" }, file.note), h("div", { class: "hash" }, `SHA-256 ${file.sha256}`), output),
    h("button", { class: "quiet compact", type: "button", onclick: (e) => attempt(e.target, output, () => downloadTuneFile(file.id, false)) }, "Download"));
  }));
}

function uploadForm(jobId) {
  const file = h("input", { type: "file", required: true });
  const note = h("textarea", { maxlength: 4000 });
  return form({}, "Send file", async () => {
    await uploadTuneFile(jobId, file.files[0], note.value, false);
    await show();
  }, h("h3", {}, "Send a file"), field("Stock file or datalog", file, "Up to 50 MB. Only you and your tuner can open it."), field("Notes (optional)", note));
}

const CAR_FIELDS = [
  ["model_year", "Year", { type: "number", min: 1950, max: 2100, required: true }],
  ["make", "Make", { maxlength: 60, required: true }], ["model", "Model and trim", { maxlength: 60, required: true }],
  ["vin", "VIN (optional)", { maxlength: 17, pattern: "[A-HJ-NPR-Za-hj-npr-z0-9]{11,17}", autocapitalize: "characters" }],
  ["engine", "Engine", { maxlength: 120 }], ["transmission", "Transmission", { maxlength: 120 }],
  ["ecu", "ECU or PCM", { maxlength: 120 }], ["fuel", "Fuel", { maxlength: 60 }],
];
function carForm(car, label) {
  const inputs = Object.fromEntries(CAR_FIELDS.map(([key, , props]) => [key, h("input", { ...props, value: car?.[key] ?? "" })]));
  const notes = h("textarea", { maxlength: 2000, value: car?.notes ?? "" });
  return form({}, label, async () => {
    const values = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.value.trim() || null]));
    values.model_year = Number(values.model_year);
    values.vin = values.vin?.toUpperCase() ?? null;
    values.notes = notes.value.trim() || null;
    await ask(car ? db.from("vehicles").update(values).eq("id", car.id) : db.from("vehicles").insert(values));
    await show();
  }, h("div", { class: "fields" }, CAR_FIELDS.map(([key, name]) => field(name, inputs[key]))), field("Notes", notes));
}

async function garage() {
  const cars = await ask(mine(db.from("vehicles").select("*,vehicle_mods(id,category,part,details)")).order("created_at"));
  return [
    ...cars.map((car) => {
      const output = h("p", { class: "message bad" });
      const part = h("input", { maxlength: 160, required: true }), details = h("input", { maxlength: 500 });
      const category = h("select", {}, ["Supercharger", "Fuel system", "Intake", "Exhaust", "Engine internals", "Ignition", "Cooling", "Driveline", "Suspension", "Other"].map((c) => h("option", {}, c)));
      const confirmRemove = h("button", {
        class: "quiet compact", type: "button",
        onclick: (e) => {
          if (e.target.textContent === "Remove car") e.target.textContent = "Remove for good?";
          else attempt(e.target, output, async () => { await ask(db.from("vehicles").delete().eq("id", car.id)); await show(); });
        },
      }, "Remove car");
      return h("details", { class: "card", open: cars.length === 1 },
        h("summary", {}, h("span", { class: "row between" }, h("strong", {}, carName(car)), h("span", { class: "soft" }, `${car.vehicle_mods.length} ${car.vehicle_mods.length === 1 ? "mod" : "mods"}`))),
        h("h3", {}, "Modifications"),
        car.vehicle_mods.length ? h("ul", { class: "lines" }, car.vehicle_mods.map((mod) => h("li", {},
          h("span", {}, h("strong", {}, mod.part), ` ${mod.category}`, mod.details && h("span", { class: "soft" }, `. ${mod.details}`)),
          h("button", { class: "quiet compact", type: "button", "aria-label": `Remove ${mod.part}`, onclick: (e) => attempt(e.target, output, async () => { await ask(db.from("vehicle_mods").delete().eq("id", mod.id)); await show(); }) }, "Remove")))) : h("p", { class: "soft" }, "Nothing listed yet."),
        form({}, "Add part", async () => {
          await ask(db.from("vehicle_mods").insert({ vehicle_id: car.id, category: category.value, part: part.value.trim(), details: details.value.trim() || null }));
          await show();
        }, h("div", { class: "fields" }, field("Type", category), field("Part", part), field("Size or details", details))),
        output,
        h("details", { class: "section" }, h("summary", {}, "Edit car details"), carForm(car, "Save car"), h("p"), confirmRemove));
    }),
    h("details", { class: "card", open: cars.length === 0 }, h("summary", {}, h("strong", {}, "Add a car")), carForm(null, "Add car")),
  ];
}

async function requests() {
  const [list, orderList] = await Promise.all([
    ask(mine(db.from("requests").select("id,subject,status,updated_at,request_messages(id,from_staff,body,created_at)")).order("updated_at", { ascending: false }).order("created_at", { referencedTable: "request_messages" })),
    ask(mine(db.from("orders").select("id,number")).neq("payment_status", "canceled").order("created_at", { ascending: false })),
  ]);
  const subject = h("input", { minlength: 3, maxlength: 140, required: true });
  const body = h("textarea", { maxlength: 5000, required: true });
  const order = h("select", {}, h("option", { value: "" }, "No order"), orderList.map((o) => h("option", { value: o.id }, o.number)));
  return [
    ...list.map((request) => {
      const reply = h("textarea", { maxlength: 5000, required: true });
      return h("details", { class: "card" },
        h("summary", {}, h("span", { class: "row between" }, h("strong", {}, request.subject), h("span", { class: "soft" }, moment(request.updated_at)), tag(REQUEST, request.status))),
        h("ul", { class: "talk" }, request.request_messages.map((m) => h("li", { class: m.from_staff && "staff" }, h("strong", { class: "small" }, m.from_staff ? "6.1HELLCAT" : "You"), "\n", m.body))),
        form({}, "Reply", async () => { await ask(db.rpc("reply_request", { p_request: request.id, p_body: reply.value })); await show(); }, field("Your reply", reply)));
    }),
    h("details", { class: "card", open: list.length === 0 }, h("summary", {}, h("strong", {}, "New request")),
      form({}, "Send request", async () => {
        await ask(db.rpc("open_request", { p_subject: subject.value, p_body: body.value, p_order: order.value || null }));
        await show();
      }, field("Subject", subject), field("Which order is this about?", order), field("Message", body, "Leave out card numbers. We'll never ask for them."))),
  ];
}

async function account() {
  const [profile, contact, factors, user] = await Promise.all([
    ask(db.from("profiles").select("full_name").eq("id", me.user_id).single()),
    ask(db.from("contact_settings").select("email_updates,sms_updates,phone_last4").single()),
    ask(db.auth.mfa.listFactors()), ask(db.auth.getUser()),
  ]);
  const name = h("input", { autocomplete: "name", maxlength: 100, value: profile.full_name ?? "" });
  const updates = h("input", { type: "checkbox", checked: contact.email_updates });
  const output = h("p", { class: "message bad" });
  return [
    h("section", { class: "card" }, h("h3", {}, "Details"), h("p", { class: "soft" }, user.user.email),
      form({}, "Save", async () => {
        await ask(db.from("profiles").update({ full_name: name.value.trim() || null }).eq("id", me.user_id));
        await ask(db.from("contact_settings").update({ email_updates: updates.checked }).eq("user_id", me.user_id));
        await show();
      }, field("Name", name), h("label", { class: "check field" }, updates, "Email me about shipping, tune status and replies. Receipts are always sent."))),
    h("section", { class: "card" }, h("h3", {}, "Text updates"), texts(contact)),
    h("section", { class: "card" }, h("h3", {}, "Authenticator app"), authenticator(factors.totp)),
    h("section", { class: "card" }, h("h3", {}, "Sign out"), h("p", {}, keptSignedIn() ? "This device stays signed in for up to 30 days. If you lose it, sign out everywhere from another one." : "Closing this tab also signs you out here."), output, h("div", { class: "actions" },
      h("button", { class: "quiet compact", type: "button", onclick: () => signOut() }, "Sign out"),
      h("button", { class: "quiet compact", type: "button", onclick: (e) => attempt(e.target, output, async () => { await db.auth.signOut({ scope: "global" }); keepSignedIn(false); location.replace("login.html"); }) }, "Sign out everywhere"))),
  ];
}

function texts(contact) {
  const output = h("p", { class: "message bad" });
  if (contact.sms_updates) return [h("p", {}, `Texts go to the number ending in ${contact.phone_last4}.`), output,
    h("button", { class: "quiet compact", type: "button", onclick: (e) => attempt(e.target, output, async () => { await call("private-data", { action: "phone-remove" }); await show(); }) }, "Stop texts and remove my number")];
  const phone = h("input", { type: "tel", autocomplete: "tel", required: true, maxlength: 20 });
  const consent = h("input", { type: "checkbox", required: true });
  const box = h("div", {}, form({}, "Text me a code", async () => {
    await call("private-data", { action: "phone-start", phone: phone.value, consent: consent.checked });
    const code = h("input", { class: "code-input", inputmode: "numeric", autocomplete: "one-time-code", maxlength: 10, required: true });
    box.replaceChildren(form({}, "Turn on texts", async () => {
      await call("private-data", { action: "phone-check", phone: phone.value, code: code.value.replace(/\D/g, "") });
      await show();
    }, field("Code from the text", code)));
  }, field("Mobile number", phone), h("label", { class: "check field" }, consent, "I agree to get automated order and tune updates by text from 6.1HELLCAT. Message and data rates may apply. Reply STOP to end them.")));
  return box;
}

function authenticator(verified) {
  const output = h("p", { class: "message bad" });
  if (verified.length) return [h("p", {}, "On. You'll enter a code from your app each time you sign in."), output,
    h("button", { class: "quiet compact", type: "button", onclick: (e) => attempt(e.target, output, async () => { await ask(db.auth.mfa.unenroll({ factorId: verified[0].id })); await show(); }) }, "Turn off")];
  const box = h("div", {}, h("p", {}, "Adds a second step, so someone who gets into your email still can't get in here."), output,
    h("button", {
      class: "quiet compact", type: "button",
      onclick: (e) => attempt(e.target, output, async () => {
        // Clear any setup that was started and never finished.
        const { all } = await ask(db.auth.mfa.listFactors());
        for (const factor of all.filter((f) => f.status === "unverified")) await ask(db.auth.mfa.unenroll({ factorId: factor.id }));
        const factor = await ask(db.auth.mfa.enroll({ factorType: "totp", issuer: "6.1HELLCAT", friendlyName: "Authenticator" }));
        const code = h("input", { class: "code-input", inputmode: "numeric", autocomplete: "one-time-code", maxlength: 8, required: true });
        box.replaceChildren(h("p", {}, "Scan this with your authenticator app, or type the key in by hand."), h("img", { class: "qr", src: factor.totp.qr_code, alt: "Setup code for your authenticator app" }), h("p", { class: "hash" }, factor.totp.secret),
          form({}, "Turn on", async () => {
            const { error } = await db.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.value.replace(/\D/g, "") });
            if (error) throw new Error("That code didn't match. Wait for the next one and try again.");
            await show();
          }, field("6-digit code", code)));
      }),
    }, "Set up"));
  return box;
}

await show();
