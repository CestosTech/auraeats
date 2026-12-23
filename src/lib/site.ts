// One build serves two addresses:
//   eats.auralr.com      diners: menus, table codes, orders (kitchen tools too)
//   kitchens.auralr.com  kitchens only: it opens on the business workspace
// The kitchens mode is picked by the address. For local testing, open any page
// with ?site=kitchens (or ?site=eats to go back); the choice is kept for the tab.

const env = import.meta.env;
const KEY = "aura_eats_site";

function pick(): boolean {
  if (/^kitchens\./i.test(location.hostname)) return true;
  if (/^eats\./i.test(location.hostname)) return false;
  try {
    const asked = new URLSearchParams(location.search).get("site");
    if (asked === "kitchens" || asked === "eats") sessionStorage.setItem(KEY, asked);
    return sessionStorage.getItem(KEY) === "kitchens";
  } catch {
    return false;
  }
}

export const kitchensSite = pick();

const swap = (from: RegExp, to: string) => (from.test(location.hostname) ? `${location.protocol}//${location.hostname.replace(from, to)}${location.port ? `:${location.port}` : ""}` : location.origin);

/** Where diners go: printed QR codes, menu links and orders always point here. */
export const dinerOrigin = String(env.VITE_DINER_SITE_URL || swap(/^kitchens\./i, "eats.")).replace(/\/+$/, "");

/** Where kitchens go: "For kitchens" links on the diner site point here. */
export const kitchensOrigin = String(env.VITE_KITCHENS_SITE_URL || swap(/^eats\./i, "kitchens.")).replace(/\/+$/, "");

/** A link to a page of the kitchens site, from either site. */
export function kitchensHref(path: string) {
  if (kitchensSite) return path;
  // No separate kitchens address (local testing): the workspace lives at /kitchen here.
  if (kitchensOrigin === location.origin) return path === "/" ? "/kitchen" : path;
  return kitchensOrigin + path;
}
