import { useEffect, useMemo, useState } from "react";
import { ChefHat, Clock, Flame, QrCode, Search, Sparkles, Star, Timer, UtensilsCrossed } from "lucide-react";
import { request, friendly } from "../lib/api";
import { type Dish, type Kitchen, enc, money, photoOf } from "../lib/eats";
import { Link } from "../lib/router";
import { kitchensHref } from "../lib/site";
import { useSeo } from "../lib/seo";
import { Button, Notice, Photo, inputClass } from "../components/forms";
import { Empty, KitchenCard, SkeletonCards, openState } from "../components/ui";
import { openScanner } from "../components/Scanner";

type Feed = { kitchens: Kitchen[]; dishes: Dish[] };

async function readAll<T>(path: string, maxPages: number) {
  const all: T[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < maxPages; page++) {
    const r: { items: T[]; nextPageToken: string | null } = await request(`${path}${cursor ? `?pageToken=${encodeURIComponent(cursor)}` : ""}`);
    all.push(...(r.items || []));
    cursor = r.nextPageToken;
    if (!cursor || seen.has(cursor)) break;
    seen.add(cursor);
  }
  return all;
}

// Published kitchens and their dishes, read once per visit.
let cache: Feed | null = null;
async function loadFeed(): Promise<Feed> {
  const [kitchenRows, dishRows] = await Promise.all([readAll<Kitchen>("/v1/catalog/restaurants", 20), readAll<Dish & { qaOnly?: boolean; published?: boolean }>("/v1/catalog/menu", 6)]);
  const kitchens = kitchenRows.filter((k) => !k.qaOnly);
  const ids = new Set(kitchens.map((k) => k.id));
  const dishes = dishRows.filter((d) => ids.has(d.restaurantId) && !d.qaOnly && d.published !== false && d.isAvailable !== false && d.name && Number(d.price) > 0);
  return { kitchens, dishes };
}

/** Best dishes first (popular, chef's pick, with a photo, kitchen open), taking turns between kitchens. */
function rank(dishes: Dish[], kitchens: Map<string, Kitchen>) {
  const score = (d: Dish) => (d.isPopular ? 4 : 0) + (d.isChefSpecial ? 3 : 0) + (photoOf(d) ? 2 : 0) + (openState(kitchens.get(d.restaurantId)!).open ? 1 : 0);
  const byKitchen = new Map<string, Dish[]>();
  for (const d of [...dishes].sort((a, b) => score(b) - score(a))) byKitchen.set(d.restaurantId, [...(byKitchen.get(d.restaurantId) || []), d]);
  const queues = [...byKitchen.values()];
  const out: Dish[] = [];
  while (queues.some((q) => q.length)) for (const q of queues) if (q.length) out.push(q.shift()!);
  return out;
}

const tidy = (category: string) => category.replace(/\s+-\s+/g, " · ").replace(/\bmenu\b/gi, "").replace(/\s{2,}/g, " ").replace(/^\s*·\s*|\s*·\s*$/g, "").trim();

const INTRO_KEY = "aura_eats_first_visit";
const INTRO_DAYS = 2;

/** The intro shows to new visitors for their first 2 days, then never again. */
function introStillNew() {
  try {
    const now = Date.now();
    const first = Number(localStorage.getItem(INTRO_KEY));
    if (!first) {
      localStorage.setItem(INTRO_KEY, String(now));
      return true;
    }
    return now - first < INTRO_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return true;
  }
}

export function HomePage() {
  const [showIntro] = useState(introStillNew);
  useSeo({ path: "/" });
  const [feed, setFeed] = useState<Feed | null>(cache);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [limit, setLimit] = useState(12);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    loadFeed()
      .then((f) => {
        cache = f;
        if (alive) setFeed(f);
      })
      .catch((e) => alive && setError(friendly(e)));
    return () => {
      alive = false;
    };
  }, [version]);

  const kitchenById = useMemo(() => new Map((feed?.kitchens || []).map((k) => [k.id, k])), [feed]);
  const ranked = useMemo(() => rank(feed?.dishes || [], kitchenById), [feed, kitchenById]);
  const popular = useMemo(() => ranked.filter((d) => photoOf(d)).slice(0, 12), [ranked]);
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of ranked) if (d.category) counts.set(tidy(d.category), (counts.get(tidy(d.category)) || 0) + 1);
    return [...counts.entries()]
      .filter(([c]) => c)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([c]) => c);
  }, [ranked]);

  const q = query.trim().toLowerCase();
  const has = (values: unknown[]) => !q || values.some((v) => String(v || "").toLowerCase().includes(q));
  // With no search or section picked, the grid continues after the popular row instead of repeating it.
  const skip = q || category ? new Set<string>() : new Set(popular.map((d) => d.id));
  const dishes = ranked.filter((d) => !skip.has(d.id) && (!category || tidy(d.category || "") === category) && has([d.name, d.description, d.category, kitchenById.get(d.restaurantId)?.name]));
  const kitchens = (feed?.kitchens || [])
    .filter((k) => has([k.name, k.cuisine, k.tagline, k.neighborhood]))
    .sort((a, b) => Number(openState(b).open) - Number(openState(a).open) || a.name.localeCompare(b.name));
  useEffect(() => setLimit(12), [q, category]);

  return (
    <div className="space-y-8">
      {showIntro && <section className="relative overflow-hidden rounded-3xl bg-aura-deep px-5 py-8 text-white sm:px-8 sm:py-12">
        <div aria-hidden className="absolute -top-16 -right-16 h-64 w-64 rounded-full bg-flash/30 blur-3xl" />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1fr_auto]">
          <div className="max-w-2xl">
            <p className="text-xs font-bold tracking-widest text-gold uppercase">AuraEats</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-5xl">Scan. Order. Eat.</h1>
            <p className="mt-3 max-w-xl text-white/80 sm:text-lg">At a restaurant? Scan the QR code on your table to see the menu and order from your phone. The kitchen confirms and starts a timer for your food.</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button type="button" onClick={openScanner} className="inline-flex items-center justify-center gap-2 rounded-full bg-gold px-6 py-3.5 text-base font-extrabold text-ink shadow-lg shadow-black/20 transition hover:brightness-95 active:scale-[0.98]">
                <QrCode className="h-5 w-5" /> Scan a table code
              </button>
              <a href="#dishes" className="inline-flex items-center justify-center gap-2 rounded-full bg-white/10 px-6 py-3.5 font-bold hover:bg-white/15">
                <UtensilsCrossed className="h-5 w-5" /> Browse dishes
              </a>
            </div>
            <ol className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/75">
              <li className="inline-flex items-center gap-1.5">
                <QrCode className="h-4 w-4 text-gold" /> Scan the code
              </li>
              <li className="inline-flex items-center gap-1.5">
                <UtensilsCrossed className="h-4 w-4 text-gold" /> Order from the menu
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Timer className="h-4 w-4 text-gold" /> Watch your wait time
              </li>
            </ol>
          </div>
          {popular.length >= 3 && (
            <div aria-hidden className="relative hidden h-72 w-80 lg:block">
              {popular.slice(0, 3).map((d, i) => (
                <div
                  key={d.id}
                  className={`absolute w-44 overflow-hidden rounded-2xl bg-white text-ink shadow-2xl ring-4 ring-white/10 ${["top-0 left-0 -rotate-6", "top-8 right-0 rotate-6", "bottom-0 left-16 rotate-1"][i]}`}
                >
                  <Photo src={photoOf(d)} alt="" className="aspect-[4/3] w-full" />
                  <p className="truncate px-3 pt-2 text-sm font-bold">{d.name}</p>
                  <p className="px-3 pb-2 text-xs font-semibold text-flash-dark">{money(d.price)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>}

      <Notice error={!feed ? error : null} retry={() => setVersion((n) => n + 1)} />

      {(!feed || popular.length > 0) && !q && (
        <section className="space-y-3">
          <div>
            <h2 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
              <Flame className="h-6 w-6 text-flash" /> Popular right now
            </h2>
            <p className="text-sm text-muted">Real dishes from kitchens on AuraEats.</p>
          </div>
          <div className="-mx-3 scroll-row flex snap-x gap-3 overflow-x-auto px-3 pb-2 sm:mx-0 sm:px-0">
            {feed ? popular.map((d) => <DishCard key={d.id} dish={d} kitchen={kitchenById.get(d.restaurantId)!} className="w-44 shrink-0 snap-start sm:w-52" />) : Array.from({ length: 5 }, (_, i) => <DishSkeleton key={i} className="w-44 shrink-0 sm:w-52" />)}
          </div>
        </section>
      )}

      <section id="dishes" className="scroll-mt-20 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">What are you hungry for?</h2>
            <p className="text-sm text-muted">Tap a dish to see the full menu and order.</p>
          </div>
          <label className="relative block sm:w-80">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search dishes or kitchens" aria-label="Search dishes or kitchens" className={`${inputClass} pl-9`} />
          </label>
        </div>
        {categories.length > 1 && (
          <div className="-mx-3 scroll-row mt-1 flex gap-2 overflow-x-auto px-3 py-1.5 sm:mx-0 sm:px-1">
            {["", ...categories].map((c) => (
              <button
                key={c || "all"}
                type="button"
                onClick={() => setCategory(c)}
                aria-pressed={category === c}
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ring-1 transition ${category === c ? "bg-ink text-white ring-ink" : "bg-white text-ink/80 ring-line hover:ring-ink/30"}`}
              >
                {c || "All"}
              </button>
            ))}
          </div>
        )}
        {!feed && !error ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <DishSkeleton key={i} />
            ))}
          </div>
        ) : dishes.length ? (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {dishes.slice(0, limit).map((d) => (
                <DishCard key={d.id} dish={d} kitchen={kitchenById.get(d.restaurantId)!} />
              ))}
            </div>
            {dishes.length > limit && (
              <div className="text-center">
                <Button onClick={() => setLimit((n) => n + 24)} className="bg-white px-6 text-ink ring-1 ring-line hover:bg-gray-50">
                  Show more dishes ({dishes.length - limit} more)
                </Button>
              </div>
            )}
          </>
        ) : feed ? (
          <Empty title={q || category ? "No dishes match" : "No dishes yet"}>{q || category ? "Try another word or section." : "Dishes appear here once kitchens publish their menu."}</Empty>
        ) : null}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight">Kitchens</h2>
          <p className="text-sm text-muted">See a menu before you go, or order for pickup.</p>
        </div>
        {!feed && !error ? (
          <SkeletonCards count={3} />
        ) : kitchens.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {kitchens.map((k) => (
              <KitchenCard key={k.id} kitchen={k} />
            ))}
          </div>
        ) : feed ? (
          <Empty title={q ? "No kitchens match" : "No kitchens yet"}>{q ? "Try another word." : "Kitchens appear here once they publish their menu."}</Empty>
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
        <Link href={kitchensHref("/")}>
          <Button className="w-full bg-flash px-6 py-3 hover:bg-flash-dark sm:w-auto">
            <Clock className="h-4 w-4" /> Start your kitchen, free
          </Button>
        </Link>
      </section>
    </div>
  );
}

function DishCard({ dish: d, kitchen: k, className = "" }: { dish: Dish; kitchen: Kitchen; className?: string }) {
  const state = openState(k);
  return (
    <Link href={`/k/${enc(k.id)}?dish=${enc(d.id)}`} className={`group flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-line transition hover:-translate-y-0.5 hover:shadow-lg active:scale-[0.98] ${className}`}>
      <div className="relative">
        <Photo src={photoOf(d)} alt={d.name} className="aspect-[4/3] w-full transition duration-300 group-hover:scale-105" />
        {(d.isPopular || d.isChefSpecial) && (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-bold text-flash-dark shadow-sm">
            {d.isChefSpecial ? <Star className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />} {d.isChefSpecial ? "Chef's special" : "Popular"}
          </span>
        )}
        {!state.open && <span className="absolute right-2 bottom-2 rounded-full bg-ink/80 px-2 py-0.5 text-[11px] font-semibold text-white">{state.text}</span>}
      </div>
      <div className="flex flex-1 flex-col gap-0.5 p-3">
        <h3 className="line-clamp-2 text-sm leading-snug font-bold">{d.name}</h3>
        <p className="truncate text-xs text-muted">{k.name}</p>
        <p className="mt-auto flex items-center justify-between pt-1.5">
          <span className="font-extrabold">{money(d.price)}</span>
          {d.prepTimeMinutes ? (
            <span className="inline-flex items-center gap-1 text-xs text-muted">
              <Timer className="h-3.5 w-3.5" /> {d.prepTimeMinutes} min
            </span>
          ) : null}
        </p>
      </div>
    </Link>
  );
}

function DishSkeleton({ className = "" }: { className?: string }) {
  return (
    <div className={`overflow-hidden rounded-2xl bg-white ring-1 ring-line ${className}`}>
      <div className="aspect-[4/3] animate-pulse bg-gray-100" />
      <div className="space-y-2 p-3">
        <div className="h-4 w-3/4 animate-pulse rounded bg-gray-100" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-gray-100" />
      </div>
    </div>
  );
}
