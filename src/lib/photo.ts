import { photoAttrs } from "../../shared/photo.js";

/** True when the phone's Data Saver is on, or the connection is very slow. */
export function saveData() {
  const c = (navigator as any).connection;
  return !!c && (c.saveData === true || /(^|-)2g$/.test(c.effectiveType || ""));
}

export const photo = (src: string, kind: "thumb" | "card" | "full" = "card") => photoAttrs(src, kind, saveData());

/**
 * Shrinks a photo on the phone before it is uploaded: camera photos of
 * 3 to 8 MB leave as roughly 300 KB. GIFs, and anything the browser can't
 * read, are sent as they are.
 */
export async function shrinkPhoto(file: File, max = 1600): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 300 * 1024) return file;
  try {
    const image = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, max / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const ctx = canvas.getContext("2d")!;
    const save = (type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.84));
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    let out = await save("image/webp");
    if (out?.type !== "image/webp") {
      // Safari can't write WebP. JPEG has no transparency, so use white.
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      out = await save("image/jpeg");
    }
    image.close();
    return out && out.size < file.size ? new File([out], file.name, { type: out.type }) : file;
  } catch {
    return file;
  }
}
