// Right-sized copies of product photos (made by api/img.js). Originals are
// around 450 KB each; a card needs about 7 KB. Shared by the app and the
// server-built product page so both ask for the same files.

const BUCKET = "https://firebasestorage.googleapis.com/v0/b/auraliberia.firebasestorage.app/o/";
export const WIDTHS = [160, 240, 360, 480, 800, 1200];
export const PATH = /^catalog\/[A-Za-z0-9_-]{1,160}\/[A-Za-z0-9_-]{1,128}\.(?:webp|jpe?g|png|gif)$/;
export const TOKEN = /^[A-Za-z0-9-]{1,64}$/;

export const originalUrl = (path, token) => `${BUCKET}${encodeURIComponent(path)}?alt=media&token=${token}`;

// Copies are kept for a year, so the number after "moving" changes when the
// way they are made does (2: clearer).
/** The same photo at one of WIDTHS. Anything not from the catalog is returned untouched. */
export function photoUrl(src, width, { moving = false } = {}) {
  if (!src || !src.startsWith(BUCKET)) return src;
  try {
    const url = new URL(src);
    const path = decodeURIComponent(url.pathname.split("/o/")[1] || "");
    const token = url.searchParams.get("token") || "";
    if (!PATH.test(path) || !TOKEN.test(token)) return src;
    return `/api/img?w=${width}&p=${path}&t=${token}${moving ? "&moving=2" : ""}`;
  } catch {
    return src;
  }
}

// thumb: small squares in rows and galleries. card: product cards.
// full: the big photo on a product page (the only one where GIFs move).
// Phones get at most the 800 px copy of the big photo, even on 3x screens.
const KINDS = {
  thumb: { widths: [160], sizes: "64px" },
  card: { widths: [240, 360, 480], sizes: "(min-width: 1024px) 230px, (min-width: 640px) 30vw, 42vw" },
  full: { widths: [480, 800, 1200], sizes: "(min-width: 768px) 600px, 66vw", moving: true },
};

/** src, srcSet and sizes for an <img>. saveData asks for the smallest copies, without movement. */
export function photoAttrs(src, kind = "card", saveData = false) {
  const { widths, sizes, moving } = KINDS[kind];
  const opts = { moving: !!moving && !saveData };
  const list = saveData ? widths.slice(0, 1) : widths;
  const small = photoUrl(src, list[Math.min(1, list.length - 1)], opts);
  if (small === src || list.length === 1) return { src: small };
  return { src: small, srcSet: list.map((w) => `${photoUrl(src, w, opts)} ${w}w`).join(", "), sizes };
}
