// Small WebP copies of catalog photos: /api/img?w=360&p=catalog/…&t=…
// Made once, then kept by Vercel's network and by the phone for a year; the
// file name is unique to each upload, so a copy never goes out of date.
// Only Aura's own catalog photos and a few fixed widths are accepted.
import sharp from "sharp";
import { PATH, TOKEN, WIDTHS, originalUrl } from "../shared/photo.js";

const KEEP = "public, max-age=31536000, s-maxage=31536000, immutable";
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_MOVING = 2 * 1024 * 1024;
const refuse = (status, text) => new Response(text, { status, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const width = Number(q.get("w"));
  const path = q.get("p") || "";
  const token = q.get("t") || "";
  const moving = /^[12]$/.test(q.get("moving") || "");
  if (!WIDTHS.includes(width) || !PATH.test(path) || !TOKEN.test(token)) return refuse(400, "Unknown photo.");
  try {
    const res = await fetch(originalUrl(path, token), { signal: AbortSignal.timeout(15000), redirect: "error" });
    if (!res.ok) return refuse(res.status === 404 || res.status === 403 ? 404 : 502, "Photo not found.");
    if (Number(res.headers.get("content-length")) > MAX_BYTES) return refuse(413, "Photo too large.");
    const bytes = Buffer.from(await res.arrayBuffer());
    const frames = moving ? (await sharp(bytes).metadata()).pages || 1 : 1;
    const make = (w) =>
      sharp(bytes, { animated: frames > 1, limitInputPixels: 120000000 })
        .rotate()
        .resize({ width: w, withoutEnlargement: true })
        // GIFs are already short of colours: below 75 they turn blocky.
        .webp(frames > 1 ? { quality: 75, effort: 4 } : { quality: width <= 480 ? 70 : 74, effort: 5 })
        .toBuffer();
    let out = await make(frames > 1 ? Math.min(width, 800) : width);
    // Moving photos carry every frame, so a long one is sent smaller.
    if (frames > 1 && width > 480 && out.length > MAX_MOVING) out = await make(480);
    return new Response(out, { headers: { "Content-Type": "image/webp", "Content-Length": String(out.length), "Cache-Control": KEEP } });
  } catch {
    // The app falls back to the original photo.
    return refuse(502, "Could not prepare this photo.");
  }
}
