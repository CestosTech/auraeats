import { useSyncExternalStore } from "react";

// The kitchens, dishes and orders AuraEats shows. They are the same records
// the Aura app and auralr.com use: kitchens are "restaurants", dishes are
// "menu" items and orders are food orders.

export type Row = Record<string, any>;

export type Choice = { id: string; name: string; price: number };
export type OptionGroup = { id: string; name: string; minSelect: number; maxSelect: number; options: Choice[] };

export type Dish = {
  id: string;
  restaurantId: string;
  name: string;
  price: number;
  description?: string;
  category?: string;
  image?: string;
  images?: string[];
  isAvailable?: boolean;
  isPopular?: boolean;
  isChefSpecial?: boolean;
  prepTimeMinutes?: number;
  availableAddons?: Choice[];
  optionGroups?: OptionGroup[];
  availableSpiceLevels?: string[];
  inventoryCount?: number | null;
};

export type Table = { id: string; name: string; area: string };

export type Kitchen = {
  id: string;
  name: string;
  cuisine?: string;
  tagline?: string;
  description?: string;
  heroImage?: string;
  logoImage?: string;
  address?: string;
  neighborhood?: string;
  isOpen?: boolean;
  openingTime?: string;
  closingTime?: string;
  openDays?: string[];
  categoryOrder?: string[];
  featuredItemIds?: string[];
  pausedUntil?: number;
  qaOnly?: boolean;
  coords?: { lat: number; lng: number } | null;
};

export const money = (n: number) => `$${(Math.round(Number(n || 0) * 100) / 100).toFixed(2)}`;
export const photoOf = (d: { image?: string; images?: string[] }) => d.images?.[0] || d.image || "";
export const enc = encodeURIComponent;

/** Dishes grouped by category, in the kitchen's own category order. */
export function menuSections(items: Dish[], order: string[] = []) {
  const groups = new Map<string, Dish[]>();
  for (const d of items) {
    const c = (d.category || "").trim() || "Menu";
    groups.set(c, [...(groups.get(c) || []), d]);
  }
  const rank = (c: string) => {
    const i = order.findIndex((o) => o.toLowerCase() === c.toLowerCase());
    return i < 0 ? 999 : i;
  };
  return [...groups.entries()].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
}

// ---------------------------------------------------------------- basket
// One kitchen at a time, kept on this device, so a diner can wander off and
// come back. A table chosen from a QR code stays with the basket.

export type Line = {
  key: string;
  dishId: string;
  name: string;
  image: string;
  unitPrice: number; // with the chosen extras, for showing only; the server prices the order
  quantity: number;
  addons: string[];
  addonNames: string[];
  spiceLevel?: string;
  notes?: string;
};
export type Basket = { kitchenId: string; kitchenName: string; table: Table | null; tableSetAt: number; lines: Line[]; /** When a table's QR code was scanned: proof enough the diner is at the restaurant. */ scannedAt?: number };

const KEY = "aura_eats_basket_v1";
// A table from a QR code is remembered for two hours, like the app.
const TABLE_MS = 2 * 60 * 60 * 1000;
const listeners = new Set<() => void>();
let basket: Basket | null = (() => {
  try {
    const b = JSON.parse(localStorage.getItem(KEY) || "null") as Basket | null;
    if (b && b.table && Date.now() - b.tableSetAt > TABLE_MS) b.table = null;
    if (b?.scannedAt && Date.now() - b.scannedAt > TABLE_MS) delete b.scannedAt;
    return b && Array.isArray(b.lines) ? b : null;
  } catch {
    return null;
  }
})();

function save(next: Basket | null) {
  // An empty basket with no table stays in memory (so the menu you're on can be added to)
  // but isn't kept on the device.
  basket = next;
  try {
    if (basket && (basket.lines.length || basket.table)) localStorage.setItem(KEY, JSON.stringify(basket));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}

export const useBasket = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => basket,
  );

export const basketCount = (b: Basket | null) => (b?.lines || []).reduce((n, l) => n + l.quantity, 0);
export const basketTotal = (b: Basket | null) => (b?.lines || []).reduce((n, l) => n + l.unitPrice * l.quantity, 0);

/** Starts a basket for this kitchen (emptying another kitchen's basket only when told to). */
export function openBasket(kitchen: Kitchen, table: Table | null) {
  if (!basket || basket.kitchenId !== kitchen.id) {
    if (basket?.lines.length) return false;
    save({ kitchenId: kitchen.id, kitchenName: kitchen.name, table, tableSetAt: Date.now(), lines: [], ...(table ? { scannedAt: Date.now() } : {}) });
  } else if (table && basket.table?.id !== table.id) save({ ...basket, table, tableSetAt: Date.now(), scannedAt: Date.now() });
  else if (table) save({ ...basket, scannedAt: Date.now() });
  return true;
}

/** True when this kitchen's table code was scanned in the last two hours. */
export const scannedAt = (b: Basket | null, kitchenId: string) => !!b && b.kitchenId === kitchenId && !!b.scannedAt && Date.now() - b.scannedAt <= TABLE_MS;

export function setTable(table: Table | null) {
  if (basket) save({ ...basket, table, tableSetAt: Date.now() });
}

export function switchKitchen(kitchen: Kitchen, table: Table | null) {
  save({ kitchenId: kitchen.id, kitchenName: kitchen.name, table, tableSetAt: Date.now(), lines: [], ...(table ? { scannedAt: Date.now() } : {}) });
}

/** Adds to the open basket; false if there is none (the menu hasn't opened one). */
export function addLine(line: Omit<Line, "key">) {
  if (!basket) return false;
  const key = [line.dishId, [...line.addons].sort().join("+"), line.spiceLevel || "", (line.notes || "").trim()].join("|");
  const old = basket.lines.find((l) => l.key === key);
  const lines = old
    ? basket.lines.map((l) => (l.key === key ? { ...l, quantity: Math.min(99, l.quantity + line.quantity) } : l))
    : [...basket.lines, { ...line, key }];
  save({ ...basket, lines });
  return true;
}

export function setQuantity(key: string, quantity: number) {
  if (!basket) return;
  save({ ...basket, lines: quantity > 0 ? basket.lines.map((l) => (l.key === key ? { ...l, quantity: Math.min(99, quantity) } : l)) : basket.lines.filter((l) => l.key !== key) });
}

export function clearLines() {
  if (basket) save({ ...basket, lines: [] });
}

// ---------------------------------------------------------------- orders

export type Step = "new" | "cooking" | "ready" | "done" | "cancelled";

/** Where an order is, in words a diner and a kitchen both understand. */
export function stepOf(o: Row): Step {
  if (o.status === "cancelled") return "cancelled";
  if (o.status === "completed") return "done";
  if (o.status === "plating" || o.status === "en-route") return "ready";
  if (o.status === "preparing") return "cooking";
  return "new";
}

export const modeLabel = (o: Row) =>
  o.diningMode === "dine-in" ? (o.diningTable ? [o.diningTable.area, o.diningTable.name].filter(Boolean).join(" · ") : "Dine in") : o.diningMode === "pickup" ? "Pickup" : "Delivery";

export const payLabel: Record<string, string> = {
  "cod-usd": "Cash (US$)",
  "cod-lrd": "Cash (L$)",
  "momo-mtn": "MTN MoMo",
  "orange-money": "Orange Money",
};

/** Whole minutes until the food should be ready; negative once it is late. */
export function minutesLeft(o: Row, now: number) {
  return o.kitchenReadyAt ? Math.ceil((Number(o.kitchenReadyAt) - now) / 60000) : null;
}

export function clock(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const shortId = (id: string) => String(id || "").replace(/^AU-/, "").slice(0, 6).toUpperCase();
