const CART_KEY = "fynlop-cart";
const CART_EVENT = "fynlop:cart-updated";
const CART_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface CartStore {
  ids: string[];
  savedAt: number;
}

export function readCart(): string[] {
  try {
    const stored = window.localStorage.getItem(CART_KEY);
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string");
    }
    const cart = parsed as CartStore;
    if (
      cart &&
      typeof cart === "object" &&
      Array.isArray(cart.ids) &&
      typeof cart.savedAt === "number" &&
      Date.now() - cart.savedAt < CART_TTL_MS
    ) {
      return cart.ids.filter((item): item is string => typeof item === "string");
    }
    return [];
  } catch {
    return [];
  }
}

export function writeCart(productIds: string[]) {
  const store: CartStore = {
    ids: [...new Set(productIds)],
    savedAt: Date.now(),
  };
  window.localStorage.setItem(CART_KEY, JSON.stringify(store));
  window.dispatchEvent(new Event(CART_EVENT));
}

export function addToCart(productId: string) {
  writeCart([...readCart(), productId]);
}

export function subscribeToCart(callback: () => void) {
  window.addEventListener(CART_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CART_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export const cartEventName = CART_EVENT;
