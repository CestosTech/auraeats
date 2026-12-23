import { request } from "./api";

// Places and the Google map, shared by directions and the location picker.
// Import only from lazily loaded components: the map uses mobile data.

export type Point = { lat: number; lng: number };
export type Suggestion = { placeId: string; title: string; subtitle?: string; fullAddress?: string };
export type Place = { address: string; area: string; coords: Point };

export const mapsKey = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "");
export const MONROVIA: Point = { lat: 6.3156, lng: -10.8074 };

/** The quiet look every map in AuraEats uses. */
export const mapStyle = {
  disableDefaultUI: true,
  zoomControl: true,
  clickableIcons: false,
  gestureHandling: "greedy",
  styles: [
    { featureType: "poi", stylers: [{ visibility: "off" }] },
    { featureType: "water", stylers: [{ color: "#c9e3d8" }] },
    { featureType: "landscape", stylers: [{ color: "#edf1eb" }] },
  ],
};

export function between(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

export const post = <T,>(path: string, body: unknown) => request<T>(path, { body });
export const suggest = (input: string, sessionToken: string) =>
  post<{ suggestions: Suggestion[] }>("/v1/maps/autocomplete", { input: input.slice(0, 160), sessionToken }).then((r) => r.suggestions || []);

export async function placeDetails(placeId: string, sessionToken: string): Promise<Place | null> {
  const r = await post<Partial<Place>>("/v1/maps/details", { placeId, sessionToken });
  return r.coords && Number.isFinite(r.coords.lat) && Number.isFinite(r.coords.lng) ? { address: r.address || "", area: r.area || "", coords: r.coords } : null;
}

/** The address at a spot; empty where Google knows no street. */
export async function addressAt(p: Point): Promise<{ address: string; area: string }> {
  try {
    const r = await post<{ address?: string; area?: string }>("/v1/maps/reverse", p);
    return { address: r.address || "", area: r.area || "" };
  } catch {
    return { address: "", area: "" };
  }
}

export function myPosition(): Promise<Point> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("no location"));
    navigator.geolocation.getCurrentPosition((fix) => resolve({ lat: fix.coords.latitude, lng: fix.coords.longitude }), reject, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });
}

let loading: Promise<any> | null = null;
/** Google's map code, loaded once. `onRefused` runs if Google refuses the key for this site. */
export function googleMaps(onRefused: () => void): Promise<any> {
  const w = window as any;
  w.gm_authFailure = onRefused;
  return (loading ??= new Promise((resolve, reject) => {
    w.__auraMap = () => resolve(w.google.maps);
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(mapsKey)}&v=weekly&loading=async&callback=__auraMap`;
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("map"));
    };
    document.head.append(script);
  }));
}
