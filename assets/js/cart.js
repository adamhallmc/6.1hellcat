// The cart holds product ids, option ids and quantities. No prices, no personal details.
const KEY = "cart";

export function readCart() {
  try {
    const items = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(items) ? items.filter((item) => item && typeof item.product_id === "string" && Array.isArray(item.option_ids)) : [];
  } catch {
    return [];
  }
}
export const writeCart = (items) => localStorage.setItem(KEY, JSON.stringify(items));
export const cartCount = () => readCart().reduce((total, item) => total + (item.quantity || 0), 0);

export function addToCart(product_id, option_ids, quantity, single) {
  const items = readCart();
  const same = (item) => item.product_id === product_id && [...item.option_ids].sort().join() === [...option_ids].sort().join();
  const match = !single && items.find(same);
  if (match) match.quantity = Math.min(10, match.quantity + quantity);
  else if (items.length >= 20) throw new Error("Your cart is full. Check out or remove something first.");
  else items.push({ product_id, option_ids, quantity });
  writeCart(items);
}
