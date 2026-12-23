import { useMemo, useState } from "react";
import { ChefHat, Clock, QrCode, Search, Timer, UtensilsCrossed } from "lucide-react";
import { request, friendly } from "../lib/api";
import { useEffect } from "react";
import { type Kitchen } from "../lib/eats";
import { Link } from "../lib/router";
import { useSeo } from "../lib/seo";
import { Button, Notice, inputClass } from "../components/forms";
import { Empty, KitchenCard, SkeletonCards, openState } from "../components/ui";

// All published kitchens, read once per visit.
let cache: Kitchen[] | null = null;
async function loadKitchens() {
  const all: Kitchen[] = [];
  let cursor: string | null = null;
  const seen = new Set<string>();
  for (let page = 0; page < 20; page++) {
    const r: { items: Kitchen[]; nextPageToken: string | null } = await request(`/v1/catalog/restaurants${cursor ? `?pageToken=${encodeURIComponent(cursor)}` : ""}`);
    all.push(...(r.items || []).filter((k) => !k.qaOnly));
    cursor = r.nextPageToken;
    if (!cursor || seen.has(cursor)) break;
    seen.add(cursor);
  }
  return all;
}

export function HomePage() {
  useSeo({ path: "/" });
  const [kitchens, setKitchens] = useState<Kitchen[] | null>(cache);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    loadKitchens()
      .then((k) => {
        cache = k;
        if (alive) setKitchens(k);
      })
      .catch((e) => alive && setError(friendly(e)));
    return () => {
      alive = false;
    };
  }, [version]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (kitchens || []).filter((k) => !q || [k.name, k.cuisine, k.tagline, k.neighborhood].some((v) => String(v || "").toLowerCase().includes(q)));
    // Open kitchens first.
    return list.sort((a, b) => Number(openState(b).open) - Number(openState(a).open) || a.name.localeCompare(b.name));
  }, [kitchens, query]);

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-aura-deep px-5 py-8 text-white sm:px-8 sm:py-12">
        <div aria-hidden className="absolute -top-16 -right-16 h-64 w-64 rounded-full bg-flash/30 blur-3xl" />
        <div className="relative max-w-2xl">
          <p className="text-xs font-bold tracking-widest text-gold uppercase">AuraEats</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-5xl">Scan. Order. We'll tell you the wait.</h1>
          <p className="mt-3 max-w-xl text-white/80 sm:text-lg">At a restaurant? Scan the QR code on your table to see the menu and order. The kitchen confirms your order and starts a timer for your food.</p>
          <div className="mt-5 flex flex-wrap gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5">
              <QrCode className="h-4 w-4 text-gold" /> Scan the table code
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5">
              <UtensilsCrossed className="h-4 w-4 text-gold" /> Choose from the menu
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5">
              <Timer className="h-4 w-4 text-gold" /> Watch your wait time
            </span>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">Kitchens</h2>
            <p className="text-sm text-muted">See a menu before you go, or order for pickup.</p>
          </div>
          <label className="relative block sm:w-80">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search kitchens or food" aria-label="Search kitchens" className={`${inputClass} pl-9`} />
          </label>
        </div>
        <Notice error={!kitchens ? error : null} retry={() => setVersion((n) => n + 1)} />
        {!kitchens && !error ? (
          <SkeletonCards />
        ) : shown.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((k) => (
              <KitchenCard key={k.id} kitchen={k} />
            ))}
          </div>
        ) : kitchens ? (
          <Empty title={query ? "No kitchens match" : "No kitchens yet"}>{query ? "Try another word." : "Kitchens appear here once they publish their menu."}</Empty>
        ) : null}
      </section>

      <section className="grid gap-4 rounded-3xl bg-white p-5 ring-1 ring-line sm:grid-cols-[1fr_auto] sm:items-center sm:p-8">
        <div>
          <p className="flex items-center gap-2 text-sm font-bold text-flash-dark">
            <ChefHat className="h-4 w-4" /> For restaurants and kitchens
          </p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight">Put your menu on every table</h2>
          <ul className="mt-3 grid gap-1.5 text-sm text-muted sm:grid-cols-2">
            <li>• Create your kitchen and list your menu with photos</li>
            <li>• Print a QR code for each table</li>
            <li>• Orders arrive on your screen with the table number</li>
            <li>• Confirm and give each guest a wait time</li>
          </ul>
        </div>
        <Link href="/kitchen">
          <Button className="w-full bg-flash px-6 py-3 hover:bg-flash-dark sm:w-auto">
            <Clock className="h-4 w-4" /> Start your kitchen, free
          </Button>
        </Link>
      </section>
    </div>
  );
}
