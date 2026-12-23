import { command } from "./api";
import { shrinkPhoto } from "./photo";

export function putFile(url: string, file: Blob, type: string, onProgress: (p: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", type);
    xhr.timeout = 120000;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("Upload could not be completed. Please try again.")));
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
    xhr.ontimeout = () => reject(new Error("Upload timed out. Please try again."));
    xhr.send(file);
  });
}

/** Uploads one photo to the kitchen's own storage and returns its address. */
export async function uploadKitchenPhoto(kitchenId: string, original: File, onProgress: (p: number) => void) {
  const file = await shrinkPhoto(original);
  if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) throw new Error("Choose a JPEG, PNG, WebP or GIF photo.");
  if (file.size > 8 * 1024 * 1024) throw new Error(`This photo is ${(file.size / 1048576).toFixed(1)} MB. Photos can be up to 8 MB.`);
  const scope = `/v1/business/${encodeURIComponent(kitchenId)}/media/uploads`;
  const start = await command(scope, { type: file.type, size: file.size }, crypto.randomUUID());
  await putFile(start.uploadUrl, file, start.type, onProgress);
  const done = await command(`${scope}/${start.id}/complete`, {});
  return String(done.url);
}
