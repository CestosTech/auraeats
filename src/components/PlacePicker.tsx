import { useEffect, useRef, useState } from "react";
import { Loader, LocateFixed, MapPin } from "lucide-react";
import { addressAt, googleMaps, mapsKey, mapStyle, MONROVIA, myPosition, placeDetails, suggest, type Place, type Point, type Suggestion } from "../lib/maps";
import { Button, inputClass, Notice } from "./forms";
import { Dialog } from "./Pickers";

/** Choose a place by phone location, search, or by tapping the map. */
export default function PlacePicker({ initial, onChoose, onClose, title = "Your location" }: { initial: Point | null; onChoose: (place: Place) => void; onClose: () => void; title?: string }) {
  const [place, setPlace] = useState<Place | null>(initial && { address: "", area: "", coords: initial });
  const [looking, setLooking] = useState(false);
  const [locating, setLocating] = useState(false);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<Suggestion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [map, setMap] = useState<any>(null);
  const [noMap, setNoMap] = useState(!mapsKey);
  const box = useRef<HTMLDivElement>(null);
  const session = useRef(crypto.randomUUID());
  const turn = useRef(0);

  // Moves the pin at once, then fills in its address.
  const pin = async (coords: Point) => {
    const mine = ++turn.current;
    setError(null);
    setPlace({ address: "", area: "", coords });
    setLooking(true);
    const found = await addressAt(coords);
    if (mine !== turn.current) return;
    setPlace({ ...found, coords });
    setLooking(false);
  };
  const tapped = useRef(pin);
  tapped.current = pin;

  useEffect(() => {
    if (initial) void pin(initial);
    let live = true;
    if (mapsKey)
      googleMaps(() => live && setNoMap(true)).then(
        (maps) => {
          if (!live || !box.current) return;
          const m = new maps.Map(box.current, { ...mapStyle, center: initial || MONROVIA, zoom: initial ? 17 : 13 });
          m.addListener("click", (e: any) => e.latLng && void tapped.current({ lat: e.latLng.lat(), lng: e.latLng.lng() }));
          setMap(m);
        },
        () => live && setNoMap(true),
      );
    return () => {
      live = false;
      turn.current++;
    };
  }, []);

  const at = place?.coords;
  useEffect(() => {
    if (!map || !at) return;
    const marker = new (window as any).google.maps.Marker({ map, position: at, draggable: true });
    marker.addListener("dragend", (e: any) => void tapped.current({ lat: e.latLng.lat(), lng: e.latLng.lng() }));
    map.panTo(at);
    if (map.getZoom() < 16) map.setZoom(17);
    return () => marker.setMap(null);
  }, [map, at?.lat, at?.lng]);

  useEffect(() => {
    if (query.trim().length < 2) return setOptions([]);
    let live = true;
    const t = setTimeout(() => suggest(query.trim(), session.current).then((r) => live && setOptions(r.slice(0, 5)), () => live && setOptions([])), 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);

  const locate = async () => {
    setLocating(true);
    setError(null);
    try {
      await pin(await myPosition());
    } catch {
      setError("We can't see your location. Allow it for this site, or search for a place near you.");
    } finally {
      setLocating(false);
    }
  };
  const choose = async (s: Suggestion) => {
    const mine = ++turn.current;
    setError(null);
    try {
      const found = await placeDetails(s.placeId, session.current);
      session.current = crypto.randomUUID();
      if (mine !== turn.current) return;
      if (!found) throw new Error();
      // Google's own address can leave out the name people searched for.
      setPlace({ ...found, address: found.address.includes(s.title) ? found.address : `${s.title}, ${found.address}` });
      setLooking(false);
      setQuery("");
    } catch {
      setError("Could not find that place. Try a landmark nearby.");
    }
  };

  return (
    <Dialog
      title={title}
      onClose={onClose}
      wide
      footer={
        <>
          <p className="flex min-h-10 items-center gap-2 text-sm" aria-live="polite">
            <MapPin className="h-5 w-5 shrink-0 text-deal" />
            <span className={place ? "line-clamp-2 font-semibold" : "text-muted"}>
              {looking ? "Finding the address…" : place ? place.address || "Pin set. You can type the street or landmark next." : noMap ? "Use your location or search for a place." : "Tap the map to place your pin."}
            </span>
          </p>
          <Button className="w-full py-3" disabled={!place || looking} onClick={() => place && onChoose(place)}>
            Use this location
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Button tone="secondary" className="w-full" disabled={locating} onClick={() => void locate()}>
          {locating ? <Loader className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />} {locating ? "Finding you…" : "Use my current location"}
        </Button>
        <div>
          <input aria-label="Search for a place" placeholder="Search a street or landmark" value={query} onChange={(e) => setQuery(e.target.value)} className={inputClass} />
          {options.map((s) => (
            <button key={s.placeId} type="button" onClick={() => void choose(s)} className="block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-gray-50">
              <span className="block font-semibold">{s.title}</span>
              {s.subtitle && <span className="block text-xs text-muted">{s.subtitle}</span>}
            </button>
          ))}
        </div>
        {!noMap && <div ref={box} className="h-[38dvh] min-h-56 overflow-hidden rounded-2xl bg-[#edf1eb]" />}
        <Notice error={error} />
      </div>
    </Dialog>
  );
}
