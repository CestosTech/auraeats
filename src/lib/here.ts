// Is the diner at the restaurant? Like the Aura app, AuraEats compares the phone's
// location with the kitchen's map pin. Scanning a table's QR code counts too (see
// scannedAt in eats.ts). This only makes ordering easier (no account, no name or
// phone at a table); it is never treated as proof by the server.

export type Here = "here" | "away" | "denied" | "unavailable";

// Inside this distance of the kitchen's pin counts as "at the restaurant".
const ZONE_M = 80;
// Phones indoors are often unsure by tens of metres; a looser reading than this is ignored.
const MAX_ACCURACY_M = 100;
const REMEMBER_MS = 2 * 60 * 60 * 1000;
const key = (kitchenId: string) => `aura_eats_here_${kitchenId}`;

export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Whether this device was found at the kitchen in the last two hours. */
export function rememberedHere(kitchenId: string) {
  try {
    return Date.now() - Number(sessionStorage.getItem(key(kitchenId)) || 0) <= REMEMBER_MS;
  } catch {
    return false;
  }
}

/** Asks for the location once and compares it with the kitchen's pin. */
export function checkHere(kitchen: { id: string; coords?: { lat: number; lng: number } | null }): Promise<Here> {
  const pin = kitchen.coords;
  if (!pin || !Number.isFinite(pin.lat) || !Number.isFinite(pin.lng) || !("geolocation" in navigator)) return Promise.resolve("unavailable");
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        // The reading's whole uncertainty may count towards being inside, up to MAX_ACCURACY_M.
        const near = distanceMeters(pin, { lat: coords.latitude, lng: coords.longitude }) - Math.min(coords.accuracy, MAX_ACCURACY_M) <= ZONE_M;
        if (near)
          try {
            sessionStorage.setItem(key(kitchen.id), String(Date.now()));
          } catch {
            /* private mode */
          }
        resolve(near ? "here" : "away");
      },
      (e) => resolve(e.code === e.PERMISSION_DENIED ? "denied" : "unavailable"),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    ),
  );
}
