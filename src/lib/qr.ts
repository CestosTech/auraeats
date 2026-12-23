import qrcode from "qrcode-generator";
import type { Table } from "./eats";
import { dinerOrigin } from "./site";

// Table QR codes. Each code opens the diner site (never kitchens.auralr.com) at /t/<kitchen>/<table>: the menu
// with the table already chosen. A code is only an address. It holds no
// account, payment or personal details, and stops working when the kitchen
// turns the table off.

export const tableUrl = (kitchenId: string, tableId: string, origin = dinerOrigin) =>
  `${origin}/t/${encodeURIComponent(kitchenId)}/${encodeURIComponent(tableId)}`;
export const kitchenUrl = (kitchenId: string, origin = dinerOrigin) => `${origin}/k/${encodeURIComponent(kitchenId)}`;

/** The dark squares of a QR code for `text`, row by row. */
export function qrModules(text: string) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => qr.isDark(y, x)));
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

/** Just the code, as an SVG path (crisp at any print size). */
export function qrPath(modules: boolean[][], x0: number, y0: number, cell: number) {
  let d = "";
  modules.forEach((row, y) => row.forEach((dark, x) => dark && (d += `M${x0 + x * cell} ${y0 + y * cell}h${cell}v${cell}h-${cell}z`)));
  return d;
}

/** A printable table card: kitchen name, table, the code and how to use it. 4 × 6 inches. */
export function tableCard(kitchenName: string, table: Table | null, url: string, accent = "#06c167") {
  const modules = qrModules(url);
  const size = 300;
  const cell = size / (modules.length + 4);
  const x0 = (400 - size) / 2 + cell * 2;
  const y0 = 150 + cell * 2;
  const label = table ? [table.area, table.name].filter(Boolean).join(" · ") : "Scan to see our menu";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600" viewBox="0 0 400 600" font-family="Plus Jakarta Sans, Inter, Arial, sans-serif">
<rect width="400" height="600" rx="24" fill="#ffffff"/>
<rect x="0" y="0" width="400" height="112" rx="24" fill="${accent}"/><rect x="0" y="80" width="400" height="32" fill="${accent}"/>
<text x="200" y="44" text-anchor="middle" font-size="15" font-weight="700" fill="#ffffff" letter-spacing="3">AURAEATS · ORDER HERE</text>
<text x="200" y="84" text-anchor="middle" font-size="26" font-weight="800" fill="#ffffff">${esc(kitchenName.slice(0, 26))}</text>
<text x="200" y="140" text-anchor="middle" font-size="20" font-weight="700" fill="#111827">${esc(label.slice(0, 34))}</text>
<rect x="${(400 - size) / 2}" y="150" width="${size}" height="${size}" rx="16" fill="#ffffff" stroke="#e5e7eb" stroke-width="2"/>
<path fill="#111827" shape-rendering="crispEdges" d="${qrPath(modules, x0, y0, cell)}"/>
<text x="200" y="490" text-anchor="middle" font-size="22" font-weight="800" fill="#111827">Scan · Choose · Enjoy</text>
<text x="200" y="520" text-anchor="middle" font-size="14" fill="#6b7280">Point your phone camera at the code.</text>
<text x="200" y="542" text-anchor="middle" font-size="14" fill="#6b7280">Order from your table. We'll tell you the wait.</text>
<text x="200" y="578" text-anchor="middle" font-size="11" fill="#9ca3af">${esc(url.replace(/^https?:\/\//, "").slice(0, 60))}</text>
</svg>`;
}

/** Saves an SVG card as a PNG (better for printing shops and WhatsApp). */
export async function downloadPng(svg: string, filename: string, scale = 3) {
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Could not draw the card."));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.width * scale;
    canvas.height = img.height * scale;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
    if (!blob) throw new Error("Could not save the card.");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } finally {
    URL.revokeObjectURL(url);
  }
}
