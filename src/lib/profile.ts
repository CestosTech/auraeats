import { command, useRemote } from "./api";
import { renameUser } from "./auth";
import type { Point } from "./maps";

// The same profile as auralr.com and the phone app: the name is on the
// account, and the phone and location are the saved delivery details.

export type Contact = { name: string; phone: string; address: string; area: string; coords: Point | null };

export const useContact = (on = true) => useRemote<{ details: Contact | null }>(on ? "/v1/me/delivery" : null);

/** With the country code, so kitchens can call and WhatsApp it; null when it isn't a phone number. */
export function fullPhone(text: string) {
  const typed = text.trim().replace(/^00/, "+");
  const digits = typed.replace(/\D/g, "");
  if (!digits) return "";
  const local = digits.replace(/^231/, "").replace(/^0/, "");
  const full = typed.startsWith("+") && !digits.startsWith("231") ? digits : `231${local}`;
  return (full.startsWith("231") ? /^231\d{7,9}$/ : /^\d{9,15}$/).test(full) ? `+${full}` : null;
}

export async function saveProfile(p: Contact) {
  const details = { name: p.name.trim(), phone: p.phone, address: p.address.trim(), area: p.address.trim() ? p.area : "", coords: p.coords };
  await command("/v1/me", { name: details.name, address: details.address });
  await command("/v1/me/delivery", details);
  await renameUser(details.name).catch(() => {});
}
