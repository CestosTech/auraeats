import { useSyncExternalStore } from "react";
import { command } from "./api";
import { onUserChange } from "./auth";

// Whether the signed-in person runs a kitchen (as owner or team member), for the
// header. Remembered on the device so the right icons show at once, and
// checked again once per visit.

type MyShop = { uid: string; href: string } | null;
const KEY = "aura_my_kitchen";
const read = (): MyShop => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "null");
  } catch {
    return null;
  }
};

let uid: string | null = null;
let value: MyShop = null;
const listeners = new Set<() => void>();

function show(next: MyShop) {
  if (next?.uid === value?.uid && next?.href === value?.href) return;
  value = next;
  listeners.forEach((l) => l());
}

/** Called with fresh /v1/portals data, here and by the kitchen pages. */
export function rememberKitchens(associations: { kind?: string; merchantId?: string }[]) {
  if (!uid) return;
  const shops = associations.filter((a) => a.kind === "restaurant" && a.merchantId);
  const next = shops.length ? { uid, href: shops.length === 1 ? `/kitchen/${encodeURIComponent(shops[0].merchantId!)}` : "/kitchen" } : null;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
  show(next);
}

onUserChange((user) => {
  // Guests (ordered without signing in) never run a kitchen.
  const id = user && !user.isAnonymous ? user.uid : null;
  if (id === uid) return;
  uid = id;
  const saved = read();
  show(id && saved?.uid === id ? saved : null);
  if (!id) return;
  command<{ associations?: any[] }>("/v1/portals")
    .then((r) => uid === id && rememberKitchens(r.associations || []))
    .catch(() => {});
});

export const useMyKitchen = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => value,
  );
