import { config } from "./config.js";

export const connected = Boolean(config.supabaseUrl && config.supabaseKey);

// Sign-in normally lives in this tab and ends when it closes. If the customer asks to stay
// signed in, it is kept on the device instead. The database ends every sign-in after 30 days.
const SESSION = "session", KEEP = "keep-signed-in-until", KEEP_MS = 30 * 24 * 60 * 60 * 1000;
export const keptSignedIn = () => Number(localStorage.getItem(KEEP)) > Date.now();
const storage = {
  getItem: (key) => sessionStorage.getItem(key) ?? localStorage.getItem(key),
  setItem: (key, value) => {
    const [keep, clear] = keptSignedIn() ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
    keep.setItem(key, value);
    clear.removeItem(key);
  },
  removeItem: (key) => { sessionStorage.removeItem(key); localStorage.removeItem(key); },
};
if (!keptSignedIn()) localStorage.removeItem(SESSION);

/** Call before signing in, so the new sign-in is saved in the right place. */
export function keepSignedIn(keep) {
  if (keep) return localStorage.setItem(KEEP, String(Date.now() + KEEP_MS));
  localStorage.removeItem(KEEP);
  const session = storage.getItem(SESSION);
  if (session) storage.setItem(SESSION, session);
}

export const db = connected
  ? window.supabase.createClient(config.supabaseUrl, config.supabaseKey, {
    auth: { storage, storageKey: SESSION, flowType: "pkce", detectSessionInUrl: false },
  })
  : null;

const NOT_CONNECTED = "The store isn't open yet. Check back soon.";

/** Unwraps a database answer or throws a message fit for the page. */
export async function ask(query) {
  const { data, error } = await query;
  if (!error) return data;
  console.error(error.code, error.message);
  throw new Error(error.code === "P0001" ? error.message : "We couldn't load or save that. Try again.");
}

/** Calls a server function. */
export async function call(name, body) {
  if (!connected) throw new Error(NOT_CONNECTED);
  const { data } = await db.auth.getSession();
  if (!data.session) throw new Error("Your sign-in has ended. Sign in again.");
  let response;
  try {
    response = await fetch(`${config.supabaseUrl}/functions/v1/${name}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: config.supabaseKey, Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("We couldn't reach the store. Check your connection and try again.");
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? "Something went wrong. Try again.");
  return result;
}

export async function catalog() {
  if (!connected) throw new Error(NOT_CONNECTED);
  return await ask(db.from("products")
    .select("id,slug,kind,title,summary,description,price_cents,shipping_cents,stock,requires_upload,image_path,active,sort,option_groups(id,name,multiple,required,sort,options(id,label,price_delta_cents,active,sort))")
    .order("sort").order("sort", { referencedTable: "option_groups" }).order("sort", { referencedTable: "option_groups.options" }));
}

export const imageUrl = (path) => db.storage.from("product-images").getPublicUrl(path).data.publicUrl;

/** What this visitor may do, as the database sees it. Null when signed out. */
export async function access() {
  if (!connected) return null;
  const { data } = await db.auth.getSession();
  if (!data.session) return null;
  const me = await ask(db.rpc("my_access"));
  if (me.admin || me.staff_expired) keepSignedIn(false); // staff sign-ins are never kept on a device
  return me;
}

/** Sends the visitor to sign in unless their session is complete. */
export async function requireSignIn(returnTo) {
  if (!connected) throw new Error(NOT_CONNECTED);
  const me = await access().catch(() => null);
  if (me?.user_id) {
    if (!keptSignedIn()) signOutWhenIdle();
    return me;
  }
  location.replace(`login.html?next=${returnTo}`);
  return await new Promise(() => {}); // the page is leaving
}

const IDLE_MS = 30 * 60 * 1000;
function signOutWhenIdle() {
  let last = Date.now();
  for (const type of ["pointerdown", "keydown", "scroll"]) addEventListener(type, () => { last = Date.now(); }, { passive: true });
  setInterval(async () => {
    if (Date.now() - last > IDLE_MS) await signOut();
  }, 30_000);
}

export async function signOut(returnTo) {
  await db.auth.signOut({ scope: "local" });
  keepSignedIn(false);
  location.replace(returnTo ? `login.html?next=${returnTo}` : "login.html");
}

async function sha256(file) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Sends a tune file straight to private storage through a one-time upload slot. */
export async function uploadTuneFile(jobId, file, note, staff) {
  if (!file) throw new Error("Choose a file first.");
  if (file.size === 0 || file.size > 50 * 1024 * 1024) throw new Error("Files can be up to 50 MB.");
  const slot = await call("files", { action: "begin", job_id: jobId, name: file.name, size: file.size, sha256: await sha256(file), note, staff });
  // Sent as plain bytes so storage never treats it as anything that can run or render.
  const { error } = await db.storage.from("tune-files").uploadToSignedUrl(slot.path, slot.token, file.slice(0, file.size, "application/octet-stream"), { contentType: "application/octet-stream" });
  if (error) throw new Error("The upload didn't finish. Try again.");
  await call("files", { action: "finish", file_id: slot.id, staff });
}

export async function downloadTuneFile(fileId, staff) {
  const { url } = await call("files", { action: "download", file_id: fileId, staff });
  location.assign(url);
}
