import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, QrCode, X } from "lucide-react";
import { navigate } from "../lib/router";

// One scanner for the whole site: any button can open it with openScanner().
let shown = false;
const listeners = new Set<() => void>();
const setShown = (next: boolean) => {
  shown = next;
  listeners.forEach((l) => l());
};
export const openScanner = () => setShown(true);
const useShown = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => shown,
  );

const kitchenId = /^[A-Za-z0-9_-]{1,128}$/;
const tableId = /^[A-Za-z0-9_-]{1,80}$/;

/**
 * Turns a scanned code into a page on this site. Accepts AuraEats links (/t/kitchen/table, /k/kitchen),
 * the Aura app's table codes (aura://dine/kitchen/table and https://…/dine/kitchen/table) on any host.
 * Only the ids are used, so a code never sends anyone to another website.
 */
export function pathFromCode(text: string): string | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (url.protocol === "aura:") {
    if (url.hostname !== "dine" || parts.length !== 2) return null;
    parts.unshift("dine");
  } else if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const [kind, k, t] = parts;
  if ((kind === "t" || kind === "dine") && parts.length === 3 && kitchenId.test(k) && tableId.test(t)) return `/t/${encodeURIComponent(k)}/${encodeURIComponent(t)}`;
  if (kind === "k" && parts.length === 2 && kitchenId.test(k)) return `/k/${encodeURIComponent(k)}`;
  return null;
}

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type Decode = (source: HTMLVideoElement | HTMLImageElement | ImageBitmap, thorough?: boolean) => Promise<string | null>;

async function makeDecoder(): Promise<Decode> {
  const native = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
  const formats: string[] = (await native?.getSupportedFormats?.().catch(() => [] as string[])) || [];
  if (native && formats.includes("qr_code")) {
    const detector = new native({ formats: ["qr_code"] });
    return async (source) => (await detector.detect(source).catch(() => []))[0]?.rawValue || null;
  }
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (source, thorough = false) => {
    const width = "videoWidth" in source ? source.videoWidth : source.width;
    const height = "videoHeight" in source ? source.videoHeight : source.height;
    if (!width || !height) return null;
    const scale = Math.min(1, (thorough ? 1200 : 640) / Math.max(width, height));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(image.data, image.width, image.height, { inversionAttempts: thorough ? "attemptBoth" : "dontInvert" })?.data || null;
  };
}

/** Rendered once in the layout. */
export function ScannerHost() {
  return useShown() ? <ScannerDialog onClose={() => setShown(false)} /> : null;
}

function ScannerDialog({ onClose }: { onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const decoder = useRef<Promise<Decode> | null>(null);
  const [state, setState] = useState<"starting" | "live" | "blocked" | "none">("starting");
  const [note, setNote] = useState<string | null>(null);

  const decode = () => (decoder.current ||= makeDecoder());
  const found = (text: string) => {
    const path = pathFromCode(text);
    if (!path) {
      setNote("That code isn't an AuraEats menu. Look for the code on your table.");
      return false;
    }
    onClose();
    navigate(path);
    return true;
  };

  useEffect(() => {
    let alive = true;
    let stream: MediaStream | null = null;
    let timer = 0;
    const close = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setState("none");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch (e) {
        if (alive) setState((e as DOMException)?.name === "NotAllowedError" ? "blocked" : "none");
        return;
      }
      if (!alive || !video.current) return stream.getTracks().forEach((t) => t.stop());
      video.current.srcObject = stream;
      await video.current.play().catch(() => {});
      setState("live");
      const read = await decode();
      const tick = async () => {
        if (!alive || !video.current) return;
        const text = video.current.readyState >= 2 ? await read(video.current) : null;
        if (text && alive && found(text)) return;
        timer = window.setTimeout(tick, 200);
      };
      tick();
    })();
    return () => {
      alive = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      window.removeEventListener("keydown", close);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fromPhoto = async (file: File | undefined) => {
    if (!file) return;
    setNote("Reading the code…");
    try {
      const bitmap = await createImageBitmap(file);
      const text = await (await decode())(bitmap, true);
      bitmap.close();
      if (!text) setNote("Couldn't find a code in that photo. Hold the phone closer and try again.");
      else found(text);
    } catch {
      setNote("Couldn't read that photo. Try again.");
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Scan a table code" className="fixed inset-0 z-[70] flex flex-col bg-ink text-white">
      <div className="flex items-center justify-between px-4 py-3">
        <p className="flex items-center gap-2 font-bold">
          <QrCode className="h-5 w-5 text-gold" /> Scan the code on your table
        </p>
        <button type="button" onClick={onClose} aria-label="Close the scanner" className="rounded-full bg-white/10 p-2 hover:bg-white/20">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="relative flex flex-1 items-center justify-center overflow-hidden">
        <video ref={video} playsInline muted className={`absolute inset-0 h-full w-full object-cover ${state === "live" ? "" : "hidden"}`} />
        {state === "live" ? (
          <div aria-hidden className="relative h-64 w-64 rounded-3xl shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] ring-4 ring-gold/90 sm:h-72 sm:w-72">
            <span className="absolute inset-x-6 top-1/2 h-0.5 animate-pulse bg-gold" />
          </div>
        ) : (
          <div className="max-w-sm px-6 text-center">
            <Camera className="mx-auto h-12 w-12 text-gold" strokeWidth={1.5} />
            <p className="mt-3 text-lg font-bold">{state === "starting" ? "Opening your camera…" : state === "blocked" ? "Camera access is off" : "This browser can't open the camera here"}</p>
            {state !== "starting" && (
              <p className="mt-1 text-sm text-white/70">
                {state === "blocked" ? "Allow the camera for this site in your browser settings, or use your camera app instead." : "Use your camera app to take a photo of the code instead."}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="space-y-3 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-center">
        <p className="min-h-5 text-sm text-white/80" aria-live="polite">
          {note || (state === "live" ? "Point your camera at the QR code. It opens the menu by itself." : "")}
        </p>
        <input ref={photoInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => (fromPhoto(e.target.files?.[0]), (e.target.value = ""))} />
        <button
          type="button"
          onClick={() => photoInput.current?.click()}
          className={`inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 font-bold sm:w-auto ${state === "live" ? "bg-white/10 hover:bg-white/20" : "bg-gold text-ink hover:brightness-95"}`}
        >
          <Camera className="h-5 w-5" /> Use my camera app
        </button>
      </div>
    </div>
  );
}
