import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Banknote, Clock, Flame, MapPin, Minus, Plus, ShoppingBag, Sparkles, Star, Store, UtensilsCrossed } from "lucide-react";
import { ApiError, command, friendly, request } from "../lib/api";
import { authConfigured, ensureAccount, requireLogin, useAuthState } from "../lib/auth";
import {
  addLine,
  basketCount,
  basketTotal,
  clearLines,
  enc,
  menuSections,
  money,
  openBasket,
  payLabel,
  photoOf,
  scannedAt,
  setQuantity,
  switchKitchen,
  useBasket,
  type Dish,
  type Kitchen,
  type Row,
  type Table,
} from "../lib/eats";
import { fullPhone, useContact } from "../lib/profile";
import { checkHere, rememberedHere, type Here } from "../lib/here";
import type { Place } from "../lib/maps";

const PlacePicker = lazy(() => import("../components/PlacePicker"));
import { goBack, navigate, useLocation } from "../lib/router";
import { useSeo } from "../lib/seo";
import { Dialog, Dropdown } from "../components/Pickers";
import { Busy, Button, Field, Notice, Photo, inputClass } from "../components/forms";
import { confirmDialog, toast } from "../components/Toast";
import { Empty, openState } from "../components/ui";

type Loaded = { restaurant: Kitchen; items: Dish[]; tables: Table[]; table: Table | null; tableError: string | null };

/** Pages through a public catalog collection until done (or a safety limit). */
async function catalogAll(kind: string, keep: (r: Row) => boolean, until?: (found: Row[]) => boolean) {
  const found: Row[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 30; i++) {
    const page: Row = await request(`/v1/catalog/${kind}${cursor ? `?pageToken=${enc(cursor)}` : ""}`);
    found.push(...(page.items || []).filter(keep));
    cursor = page.nextPageToken;
    if (!cursor || until?.(found)) break;
  }
  return found;
}

/** The kitchen's menu from the public catalog, for an API that doesn't have /v1/kitchens/:id/menu yet. */
async function catalogMenu(kitchenId: string): Promise<Row> {
  const [kitchen] = await catalogAll("restaurants", (r) => r.id === kitchenId, (f) => f.length > 0);
  if (!kitchen || kitchen.qaOnly) throw new ApiError("This kitchen is not currently available.", 404, "KITCHEN_UNAVAILABLE");
  const items = await catalogAll("menu", (d) => d.restaurantId === kitchenId);
  const tables = (kitchen.diningTables || []).filter((t: Row) => t.active !== false).map((t: Row) => ({ id: t.id, name: t.name, area: t.area }));
  return { restaurant: kitchen, items, tables, nextPageToken: null };
}

/** The whole menu (every page), and the table when the visit came from a table code. */
async function loadMenu(kitchenId: string, tableId?: string): Promise<Loaded> {
  let tableError: string | null = null;
  let first: Row | null = null;
  if (tableId) {
    try {
      first = await request(`/v1/dining/${enc(kitchenId)}/${enc(tableId)}`);
    } catch (e: any) {
      // A switched-off table still shows the menu; the diner picks a table or orders to pick up.
      if (e instanceof ApiError && e.code === "TABLE_UNAVAILABLE") tableError = e.message;
      else throw e;
    }
  }
  let page: Row = first as Row;
  if (!page) {
    try {
      page = await request(`/v1/kitchens/${enc(kitchenId)}/menu`);
    } catch (e: any) {
      // An older API answers this new address with "sign in" or "not found": read the public catalog instead.
      if (!(e instanceof ApiError) || ![401, 404].includes(e.status) || e.code === "KITCHEN_UNAVAILABLE") throw e;
      page = await catalogMenu(kitchenId);
    }
  }
  const items: Dish[] = [...(page.items || [])];
  let cursor: string | null = page.nextPageToken;
  const base = page.table ? `/v1/dining/${enc(kitchenId)}/${enc(tableId!)}` : `/v1/kitchens/${enc(kitchenId)}/menu`;
  for (let i = 0; cursor && i < 10; i++) {
    const next: Row = await request(`${base}?after=${enc(cursor)}`);
    items.push(...(next.items || []));
    cursor = next.nextPageToken;
  }
  const tables: Table[] = page.tables || (page.restaurant?.diningTables || []).filter((t: Row) => t.active !== false).map((t: Row) => ({ id: t.id, name: t.name, area: t.area }));
  return { restaurant: page.restaurant, items, tables, table: page.table || null, tableError };
}

export function MenuPage({ kitchenId, tableId }: { kitchenId: string; tableId?: string }) {
  const { params } = useLocation();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [dish, setDish] = useState<Dish | null>(null);
  const [checkout, setCheckout] = useState(params.get("basket") === "1");
  const [active, setActive] = useState("");
  const basket = useBasket();
  const wanted = params.get("dish");
  // A link from the home page can open one dish straight away.
  useEffect(() => {
    const d = wanted && data?.items.find((i) => i.id === wanted);
    if (d) setDish(d);
  }, [data, wanted]);

  useEffect(() => {
    let alive = true;
    setError(null);
    loadMenu(kitchenId, tableId)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(friendly(e)));
    return () => {
      alive = false;
    };
  }, [kitchenId, tableId, version]);

  // Joins (or starts) this kitchen's basket and keeps the scanned table with it.
  const kitchen = data?.restaurant;
  useEffect(() => {
    if (!kitchen) return;
    if (openBasket(kitchen, data.table)) return;
    void confirmDialog("Start a new basket?", `Your basket has food from ${basket?.kitchenName || "another kitchen"}. Ordering here empties it.`, "Start new basket").then((ok) =>
      ok ? switchKitchen(kitchen, data.table) : navigate(`/k/${enc(basket!.kitchenId)}`, { replace: true }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kitchen?.id, data?.table?.id]);

  useSeo(
    {
      title: kitchen ? `${kitchen.name} menu` : "Menu",
      description: kitchen ? `${kitchen.name}${kitchen.cuisine ? `, ${kitchen.cuisine}` : ""}. See the menu and order on AuraEats.` : undefined,
      image: kitchen?.heroImage || undefined,
      path: `/k/${kitchenId}`,
      noindex: !!tableId,
    },
    [kitchen?.id],
  );

  // A table code is only half the check: the phone must also be at the kitchen (when it has a map pin).
  const [here, setHere] = useState<HereState>(null);
  const tableVisit = !!data?.table || (!!kitchen && scannedAt(basket, kitchen.id));
  const recheck = () => {
    if (!kitchen) return;
    if (!kitchen.coords) return setHere("here");
    setHere("checking");
    void checkHere(kitchen).then(setHere);
  };
  useEffect(() => {
    if (!kitchen || !tableVisit || here) return;
    if (!kitchen.coords || rememberedHere(kitchen.id)) setHere("here");
    else recheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kitchen?.id, tableVisit]);

  const sections = useMemo(() => menuSections(data?.items || [], kitchen?.categoryOrder), [data, kitchen]);
  const featured = useMemo(() => (data?.items || []).filter((d) => d.isPopular || d.isChefSpecial || kitchen?.featuredItemIds?.includes(d.id)).slice(0, 8), [data, kitchen]);
  const refs = useRef<Record<string, HTMLElement | null>>({});
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.getAttribute("data-section") || "")), { rootMargin: "-40% 0px -55% 0px" });
    Object.values(refs.current).forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [sections]);

  if (error)
    return (
      <Empty title="This menu isn't available">
        <p>{error}</p>
        <Button className="mt-4" onClick={() => setVersion((n) => n + 1)}>
          Try again
        </Button>
      </Empty>
    );
  if (!data || !kitchen) return <Busy text="Opening the menu…" />;

  const state = openState(kitchen);
  const mine = basket?.kitchenId === kitchen.id ? basket : null;
  const count = basketCount(mine);
  const table = mine?.table ?? data.table;
  const scanned = !!table && (!!data.table || scannedAt(basket, kitchen.id));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className="overflow-hidden rounded-3xl bg-white ring-1 ring-line">
        <div className={`relative bg-gradient-to-br from-orange-100 to-amber-50 ${kitchen.heroImage ? "aspect-[21/9]" : "h-28 sm:h-36"}`}>
          {kitchen.heroImage && <Photo src={kitchen.heroImage} alt={kitchen.name} className="h-full w-full" />}
          {!tableId && (
            <button type="button" onClick={() => goBack("/")} aria-label="Back" className="absolute top-3 left-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 shadow">
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
        </div>
        <div className="relative px-4 pt-3 pb-4 sm:px-5">
          <span className="absolute -top-9 left-4 flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-white shadow ring-4 ring-white sm:left-5">
            {kitchen.logoImage ? <Photo src={kitchen.logoImage} alt="" className="h-full w-full" /> : <Store className="h-7 w-7 text-flash" />}
          </span>
          <div className="pt-7">
            <h1 className="text-2xl font-extrabold tracking-tight">{kitchen.name}</h1>
            {(kitchen.tagline || kitchen.cuisine) && <p className="text-muted">{kitchen.tagline || kitchen.cuisine}</p>}
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              <span className={`inline-flex items-center gap-1 font-semibold ${state.open ? "text-aura-dark" : "text-deal"}`}>
                <Clock className="h-4 w-4" /> {state.text}
              </span>
              {kitchen.address && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-4 w-4" /> {kitchen.address}
                </span>
              )}
            </p>
          </div>
        </div>
      </section>

      {scanned && here !== "checking" && here !== "here" && here !== null ? (
        <div className="flex items-center gap-3 rounded-2xl bg-gold/15 px-4 py-3 text-ink ring-1 ring-gold/40">
          <MapPin className="h-5 w-5 shrink-0 text-flash" />
          <p className="flex-1 text-sm font-semibold">
            {here === "denied" ? "Allow location so we can send your food to your table. Without it, you can order for pickup." : here === "away" ? `You don't seem to be at ${kitchen.name}. You can order for pickup.` : "We couldn't check your location. You can order for pickup."}
          </p>
          <button type="button" onClick={recheck} className="shrink-0 text-sm font-bold text-aura-dark underline">
            Check again
          </button>
        </div>
      ) : (
        (table || data.tableError) && (
          <div className={`flex items-center gap-3 rounded-2xl px-4 py-3 ${table ? "bg-aura/10 text-aura-deep" : "bg-deal-soft text-deal"}`}>
            <UtensilsCrossed className="h-5 w-5 shrink-0" />
            <p className="text-sm font-semibold">
              {table ? (here === "checking" ? <>Checking you're at {kitchen.name}…</> : <>You're at <b>{[table.area, table.name].filter(Boolean).join(" · ")}</b>. Your food comes to your table.</>) : data.tableError}
            </p>
          </div>
        )
      )}

      {sections.length > 1 && (
        <nav aria-label="Menu sections" className="sticky top-16 z-30 -mx-3 bg-page/95 px-3 py-2 backdrop-blur sm:mx-0 sm:px-0">
          <div className="scroll-row -m-1 flex gap-2 overflow-x-auto p-1">
            {sections.map(([name]) => (
              <button
                key={name}
                type="button"
                onClick={() => refs.current[name]?.scrollIntoView({ behavior: "smooth", block: "start" })}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition ${active === name ? "bg-ink text-white ring-ink" : "bg-white ring-line hover:ring-ink"}`}
              >
                {name}
              </button>
            ))}
          </div>
        </nav>
      )}

      {!data.items.length && <Empty title="The menu is on its way">This kitchen hasn't added dishes yet.</Empty>}

      {featured.length > 0 && sections.length > 1 && (
        <section>
          <h2 className="mb-2 flex items-center gap-2 text-lg font-extrabold">
            <Sparkles className="h-5 w-5 text-flash" /> Popular here
          </h2>
          <div className="scroll-row -m-1 flex gap-3 overflow-x-auto p-1">
            {featured.map((d) => (
              <button key={d.id} type="button" disabled={d.isAvailable === false} onClick={() => setDish(d)} className="w-40 shrink-0 overflow-hidden rounded-2xl bg-white text-left ring-1 ring-line disabled:opacity-50">
                <Photo src={photoOf(d)} alt={d.name} className="aspect-square w-full" />
                <span className="block p-2.5">
                  <span className="line-clamp-2 block text-sm font-semibold">{d.name}</span>
                  <span className="mt-0.5 block text-sm font-extrabold">{money(d.price)}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {sections.map(([name, dishes]) => (
        <section key={name} ref={(el) => void (refs.current[name] = el)} data-section={name} className="scroll-mt-32">
          <h2 className="mb-2 text-lg font-extrabold">{name}</h2>
          <div className="divide-y divide-line overflow-hidden rounded-2xl bg-white ring-1 ring-line">
            {dishes.map((d) => (
              <DishRow key={d.id} dish={d} count={(mine?.lines || []).filter((l) => l.dishId === d.id).reduce((n, l) => n + l.quantity, 0)} onOpen={() => setDish(d)} />
            ))}
          </div>
        </section>
      ))}

      {count > 0 && (
        <div className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-3xl md:bottom-6">
          <button type="button" onClick={() => setCheckout(true)} className="fx-toast flex w-full items-center gap-3 rounded-2xl bg-flash px-4 py-3.5 text-white shadow-xl hover:bg-flash-dark">
            <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-white/20 px-2 text-sm font-extrabold">{count}</span>
            <span className="flex-1 text-left font-extrabold">View basket</span>
            <span className="font-extrabold">{money(basketTotal(mine))}</span>
          </button>
        </div>
      )}

      {dish && <DishSheet dish={dish} disabled={!state.open} onClose={() => setDish(null)} />}
      {checkout && mine && <Checkout kitchen={kitchen} table={table} scanned={scanned} here={kitchen.coords ? here : "here"} onRecheck={recheck} onClose={() => setCheckout(false)} />}
    </div>
  );
}

function DishRow({ dish: d, count, onOpen }: { dish: Dish; count: number; onOpen: () => void }) {
  const off = d.isAvailable === false || d.inventoryCount === 0;
  return (
    <button type="button" disabled={off} onClick={onOpen} className="flex w-full gap-3 p-3 text-left transition hover:bg-gray-50 disabled:cursor-not-allowed sm:p-4">
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className={`font-bold ${off ? "text-muted" : ""}`}>{d.name}</span>
          {d.isChefSpecial && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-gold/20 px-2 py-0.5 text-[11px] font-bold text-amber-800">
              <Star className="h-3 w-3 fill-current" /> Chef's special
            </span>
          )}
          {d.isPopular && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-flash/10 px-2 py-0.5 text-[11px] font-bold text-flash-dark">
              <Flame className="h-3 w-3" /> Popular
            </span>
          )}
        </span>
        {d.description && <span className="mt-0.5 line-clamp-2 block text-sm text-muted">{d.description}</span>}
        <span className="mt-1.5 flex items-center gap-3 text-sm">
          <b>{money(d.price)}</b>
          {off ? <span className="font-semibold text-deal">Sold out</span> : d.prepTimeMinutes ? <span className="text-xs text-muted">about {d.prepTimeMinutes} min</span> : null}
        </span>
      </span>
      <span className="relative shrink-0">
        {photoOf(d) ? <Photo src={photoOf(d)} alt="" className={`h-24 w-24 rounded-xl ${off ? "opacity-50 grayscale" : ""}`} /> : <span className="block h-12 w-12" />}
        {!off && (
          <span className={`absolute -right-1 -bottom-1 flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-sm font-extrabold shadow ring-2 ring-white ${count ? "bg-flash text-white" : "bg-white text-ink"}`}>
            {count || <Plus className="h-4 w-4" />}
          </span>
        )}
      </span>
    </button>
  );
}

function DishSheet({ dish: d, disabled, onClose }: { dish: Dish; disabled: boolean; onClose: () => void }) {
  const groups = d.optionGroups || [];
  const addons = d.availableAddons || [];
  const spices = d.availableSpiceLevels || [];
  const [picked, setPicked] = useState<string[]>(() => groups.flatMap((g) => (g.minSelect >= 1 && g.maxSelect === 1 ? [g.options[0].id] : [])));
  const [spice, setSpice] = useState(spices.includes("No Pepper") ? "No Pepper" : spices[0] || "");
  const [notes, setNotes] = useState("");
  const [qty, setQty] = useState(1);
  const choices = [...addons, ...groups.flatMap((g) => g.options)];
  const unit = d.price + picked.reduce((n, id) => n + (choices.find((c) => c.id === id)?.price || 0), 0);
  const missing = groups.find((g) => {
    const n = g.options.filter((o) => picked.includes(o.id)).length;
    return n < g.minSelect || n > g.maxSelect;
  });
  const toggle = (id: string, group?: Row) => {
    if (group && group.maxSelect === 1) {
      const others = group.options.map((o: Choice) => o.id);
      setPicked((p) => [...p.filter((x) => !others.includes(x)), id]);
    } else setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : group && group.options.filter((o: Choice) => p.includes(o.id)).length >= group.maxSelect ? p : [...p, id]));
  };
  const add = () => {
    const added = addLine({
      dishId: d.id,
      name: d.name,
      image: photoOf(d),
      unitPrice: unit,
      quantity: qty,
      addons: picked,
      addonNames: picked.map((id) => {
        const g = groups.find((x) => x.options.some((o) => o.id === id));
        const c = choices.find((x) => x.id === id);
        return g ? `${g.name}: ${c?.name}` : c?.name || "";
      }),
      spiceLevel: spices.length ? spice : undefined,
      notes: notes.trim() || undefined,
    });
    toast(added ? `${qty} × ${d.name} added` : "Couldn't add that. Reload the menu and try again.");
    if (added) onClose();
  };
  const choiceRow = (c: Choice, on: boolean, onClick: () => void, round: boolean) => (
    <button key={c.id} type="button" role={round ? "radio" : "checkbox"} aria-checked={on} onClick={onClick} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ring-1 ring-line hover:ring-ink">
      <span className={`flex h-5 w-5 shrink-0 items-center justify-center ring-2 ${round ? "rounded-full" : "rounded-md"} ${on ? "bg-flash ring-flash" : "ring-gray-300"}`}>{on && <span className={`h-2 w-2 bg-white ${round ? "rounded-full" : "rounded-sm"}`} />}</span>
      <span className="flex-1 font-semibold">{c.name}</span>
      {c.price > 0 && <span className="text-muted">+{money(c.price)}</span>}
    </button>
  );
  return (
    <Dialog
      title={d.name}
      wide
      onClose={onClose}
      footer={
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 rounded-full ring-1 ring-line">
            <button type="button" aria-label="One less" disabled={qty <= 1} onClick={() => setQty(qty - 1)} className="flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-30">
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-6 text-center font-extrabold tabular-nums">{qty}</span>
            <button type="button" aria-label="One more" disabled={qty >= 99} onClick={() => setQty(qty + 1)} className="flex h-11 w-11 items-center justify-center rounded-full">
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <Button className="flex-1 bg-flash py-3 hover:bg-flash-dark" disabled={disabled || !!missing} onClick={add}>
            {disabled ? "Not taking orders now" : missing ? `Choose ${missing.name}` : `Add · ${money(unit * qty)}`}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {photoOf(d) && <Photo src={photoOf(d)} alt={d.name} className="aspect-[4/3] w-full rounded-2xl" />}
        <div>
          <p className="text-xl font-extrabold">{money(d.price)}</p>
          {d.description && <p className="mt-1 text-sm whitespace-pre-line text-muted">{d.description}</p>}
        </div>
        {groups.map((g) => (
          <fieldset key={g.id} className="space-y-2">
            <legend className="mb-2 flex w-full items-center justify-between text-sm font-bold">
              {g.name}
              <span className="text-xs font-semibold text-muted">{g.minSelect ? (g.maxSelect === 1 ? "Choose 1" : `Choose ${g.minSelect}-${g.maxSelect}`) : `Optional, up to ${g.maxSelect}`}</span>
            </legend>
            {g.options.map((o) => choiceRow(o, picked.includes(o.id), () => toggle(o.id, g), g.maxSelect === 1))}
          </fieldset>
        ))}
        {addons.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-bold">Extras</legend>
            {addons.map((a) => choiceRow(a, picked.includes(a.id), () => toggle(a.id), false))}
          </fieldset>
        )}
        {spices.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-bold">Pepper</legend>
            <div className="flex flex-wrap gap-2">
              {spices.map((s) => (
                <button key={s} type="button" aria-pressed={spice === s} onClick={() => setSpice(s)} className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 ${spice === s ? "bg-ink text-white ring-ink" : "bg-white ring-line"}`}>
                  {s}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <Field label="Note for the kitchen (optional)">
          <textarea rows={2} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. no onions, extra sauce" className={inputClass} />
        </Field>
      </div>
    </Dialog>
  );
}
type Choice = { id: string; name: string; price: number };

// ---------------------------------------------------------------- checkout

type Mode = "dine-in" | "pickup" | "delivery";
export type HereState = Here | "checking" | null;

// Three ways to order (they follow the Aura app):
//  1. At the table: the diner scanned a table code AND their phone is at the kitchen
//     (or the kitchen has no map pin). They order as a guest on this device: no sign-in,
//     name or phone. The kitchen serves the table; they pay the server.
//  2. Not at a table: pickup or delivery. Sign in with Google, then name, phone and,
//     for delivery, the address on the map. Delivery is paid on delivery.
//  3. Scanned a table code but not at the restaurant: pickup only, as in 2.
// Pickup needs a pickup time and is paid first by mobile money, to the kitchen,
// with the order's reference.

const DELIVERY_KEY = "aura_eats_delivery";
const savedPlace = (): Place | null => {
  try {
    const p = JSON.parse(localStorage.getItem(DELIVERY_KEY) || "null");
    return p?.coords && Number.isFinite(p.coords.lat) && Number.isFinite(p.coords.lng) ? p : null;
  } catch {
    return null;
  }
};

/** Pickup times: as soon as it's ready, or every 15 minutes from 30 minutes ahead (the server's minimum). */
function pickupSlots(now = Date.now()) {
  const step = 15 * 60000;
  const first = Math.ceil((now + 32 * 60000) / step) * step;
  const today = new Date(now).toDateString();
  const out: { value: string; label: string }[] = [];
  for (let t = first; t < first + 12 * 3600000; t += step) {
    const d = new Date(t);
    const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    out.push({ value: String(t), label: d.toDateString() === today ? `Today, ${time}` : `Tomorrow, ${time}` });
  }
  return out;
}

/** "Delivery from $1.50": the kitchen's cheapest area, before an address is chosen. */
function deliveryFrom(kitchen: Row): number | null {
  if (Array.isArray(kitchen.deliveryZones)) {
    const fees = kitchen.deliveryZones.filter((z: Row) => z.enabled && Number.isInteger(z.feeMinor)).map((z: Row) => z.feeMinor);
    if (Number.isInteger(kitchen.otherAreasFeeMinor)) fees.push(kitchen.otherAreasFeeMinor);
    return fees.length ? Math.min(...fees) / 100 : null;
  }
  return Number.isFinite(Number(kitchen.deliveryFeeUsd)) ? Number(kitchen.deliveryFeeUsd) : null;
}

function Checkout({ kitchen, table, scanned, here, onRecheck, onClose }: { kitchen: Kitchen; table: Table | null; scanned: boolean; here: HereState; onRecheck: () => void; onClose: () => void }) {
  const basket = useBasket();
  const { user, ready: authReady } = useAuthState();
  const signedIn = !!user && !user.isAnonymous;
  const contact = useContact(signedIn);
  const lines = basket?.kitchenId === kitchen.id ? basket.lines : [];
  const atTable = scanned && !!table && here === "here";
  const modes: Mode[] = atTable ? ["dine-in"] : scanned ? ["pickup"] : ["pickup", "delivery"];
  const [picked, setPicked] = useState<Mode>(modes[0]);
  const mode: Mode = modes.includes(picked) ? picked : modes[0];
  const [guestFailed, setGuestFailed] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [place, setPlace] = useState<Place | null>(savedPlace);
  const [address, setAddress] = useState(() => savedPlace()?.address || "");
  const [picking, setPicking] = useState(false);
  const [when, setWhen] = useState("");
  const [cash, setCash] = useState("cod-usd");
  const [quote, setQuote] = useState<Row | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const key = useRef(crypto.randomUUID());
  const slots = useMemo(() => pickupSlots(), []);

  useEffect(() => {
    const c = contact.data?.details;
    setName((v) => v || c?.name || user?.displayName || "");
    setPhone((v) => v || c?.phone || "");
  }, [contact.data, user]);

  // At the table, a guest account is made quietly on this device (prices are checked per account).
  useEffect(() => {
    if (!atTable || !authReady || user || !authConfigured || guestFailed || !lines.length) return;
    ensureAccount().catch((e) => {
      setGuestFailed(true);
      const code = String(e?.code || "");
      setError(/admin-restricted|operation-not-allowed/.test(code) ? "Ordering without an account isn't switched on yet. Sign in to order." : friendly(e));
    });
  }, [atTable, authReady, user, guestFailed, lines.length]);

  // Pickup is paid first by mobile money; the quote says which network the kitchen takes.
  const momo: Row | null = quote?.payTo || null;
  const pay = mode === "pickup" ? momo?.network || "cod-usd" : cash;
  const scheduledFor = mode === "pickup" && when && when !== "asap" ? Number(when) : null;
  const order = (): Row => ({
    orderType: "food",
    merchantId: kitchen.id,
    items: lines.map((l) => ({ itemId: l.dishId, quantity: l.quantity, ...(l.addons.length ? { addons: l.addons } : {}), ...(l.spiceLevel ? { spiceLevel: l.spiceLevel } : {}), ...(l.notes ? { notes: l.notes } : {}) })),
    diningMode: mode,
    paymentMethod: pay,
    tipMinor: 0,
    ...(mode === "dine-in" && table ? { diningTableId: table.id } : { customerName: name.trim(), customerPhone: fullPhone(phone) || phone.trim() }),
    ...(mode === "delivery" && place ? { deliveryAddress: address.trim() || place.address, deliveryArea: place.area || "", deliveryCoords: place.coords } : {}),
    ...(scheduledFor ? { scheduledFor } : {}),
  });

  // The server works out the real price (and the delivery fee for the address).
  const canQuote = !!user && lines.length > 0 && (atTable ? true : signedIn) && (mode !== "delivery" || !!place);
  const signature = JSON.stringify([lines.map((l) => [l.key, l.quantity]), mode, table?.id, pay, place?.coords, scheduledFor, user?.uid, canQuote]);
  useEffect(() => {
    if (!canQuote) {
      setQuote(null);
      return;
    }
    let alive = true;
    setQuoting(true);
    setError(null);
    command("/v1/order-quotes", order())
      .then((r) => alive && setQuote(r.quote))
      .catch((e) => {
        if (!alive) return;
        setQuote(null);
        setError(friendly(e));
      })
      .finally(() => alive && setQuoting(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const choosePlace = (p: Place) => {
    setPlace(p);
    setAddress(p.address);
    setPicking(false);
    try {
      localStorage.setItem(DELIVERY_KEY, JSON.stringify(p));
    } catch {
      /* private mode */
    }
  };

  const place_ = async () => {
    if (!quote) return;
    setPlacing(true);
    setError(null);
    try {
      const r = await command("/v1/orders", { ...order(), expectedTotalMinor: quote.amountMinor }, key.current);
      clearLines();
      toast(mode === "pickup" ? "Order placed. Pay the kitchen to confirm it." : "Order sent to the kitchen");
      navigate(`/orders/${enc(r.order.id)}`);
    } catch (e: any) {
      setError(friendly(e));
      // A changed price needs a fresh quote and key.
      if (e?.code === "PRICE_CHANGED") key.current = crypto.randomUUID();
    } finally {
      setPlacing(false);
    }
  };

  const phoneOk = !!fullPhone(phone);
  const pickupBlocked = mode === "pickup" && !!quote && !momo;
  const missing =
    mode === "dine-in"
      ? null
      : !name.trim()
        ? "Enter your name"
        : !phoneOk
          ? "Enter your phone number"
          : mode === "delivery" && !place
            ? "Choose your delivery address"
            : mode === "pickup" && !when
              ? "Choose a pickup time"
              : null;
  const ready = !!quote && !quoting && !missing && !pickupBlocked && lines.length > 0;
  const signIn = () => void requireLogin(mode === "delivery" ? "Sign in to order for delivery. It takes a few seconds." : "Sign in to order for pickup. It takes a few seconds.");
  const fromFee = deliveryFrom(kitchen as Row);
  const sum = (label: string, value: string, strong = false, tone = "") => (
    <p className={`flex justify-between ${strong ? "border-t border-line pt-1.5 text-base font-extrabold" : ""} ${tone}`}>
      <span>{label}</span>
      <span>{value}</span>
    </p>
  );

  let footer;
  if (!lines.length) footer = null;
  else if (atTable)
    footer = user ? (
      <Button className="w-full bg-flash py-3.5 text-base hover:bg-flash-dark" disabled={!ready || placing} onClick={place_}>
        {placing ? "Sending to the kitchen…" : quoting || !quote ? "Checking prices…" : `Place order · ${money(quote.total)}`}
      </Button>
    ) : guestFailed ? (
      <Button className="w-full bg-flash py-3.5 text-base hover:bg-flash-dark" onClick={signIn}>
        Sign in to order
      </Button>
    ) : (
      <Button className="w-full bg-flash py-3.5 text-base hover:bg-flash-dark" disabled>
        Getting your order ready…
      </Button>
    );
  else if (!signedIn)
    footer = (
      <Button className="w-full bg-flash py-3.5 text-base hover:bg-flash-dark" disabled={!authReady} onClick={signIn}>
        Sign in to order
      </Button>
    );
  else
    footer = (
      <Button className="w-full bg-flash py-3.5 text-base hover:bg-flash-dark" disabled={!ready || placing} onClick={place_}>
        {placing ? "Sending to the kitchen…" : quoting ? "Checking prices…" : missing || (pickupBlocked ? "Pickup isn't available" : quote ? `Place order · ${money(quote.total)}` : "Place order")}
      </Button>
    );

  return (
    <Dialog
      title="Your order"
      wide
      onClose={() => !placing && onClose()}
      footer={
        footer && (
          <>
            <Notice error={error} />
            {footer}
          </>
        )
      }
    >
      {!lines.length ? (
        <Empty title="Your basket is empty" icon={<ShoppingBag className="h-10 w-10 text-flash" strokeWidth={1.5} />}>
          Add dishes from the menu.
        </Empty>
      ) : (
        <div className="space-y-5">
          {atTable ? (
            <p className="flex items-center gap-2 rounded-2xl bg-aura/10 px-4 py-3 text-sm text-aura-deep">
              <UtensilsCrossed className="h-5 w-5 shrink-0" />
              <span>
                Your food comes to <b>{[table!.area, table!.name].filter(Boolean).join(" · ")}</b>. Check it's your table, then place your order.
              </span>
            </p>
          ) : (
            scanned && (
              <div className="rounded-2xl bg-gold/15 p-3 text-sm ring-1 ring-gold/40">
                <p className="font-bold">{here === "checking" ? "Checking you're at the restaurant…" : "You can order for pickup"}</p>
                {here !== "checking" && (
                  <p className="text-ink/75">
                    {here === "denied"
                      ? "Location is off, so we can't send food to your table. Allow location and check again, or sign in and order for pickup."
                      : here === "away"
                        ? `Table orders work only inside ${kitchen.name}. Check again when you're there, or sign in and order for pickup.`
                        : "We couldn't check your location. Check again, or sign in and order for pickup."}
                  </p>
                )}
                {here !== "checking" && (
                  <Button tone="secondary" className="mt-2" onClick={onRecheck}>
                    <MapPin className="h-4 w-4" /> Check again
                  </Button>
                )}
              </div>
            )
          )}

          <ul className="divide-y divide-line rounded-2xl ring-1 ring-line">
            {lines.map((l) => (
              <li key={l.key} className="flex gap-3 p-3">
                {l.image && <Photo src={l.image} alt="" className="h-14 w-14 shrink-0 rounded-xl" />}
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{l.name}</p>
                  {[...l.addonNames, l.spiceLevel && l.spiceLevel !== "No Pepper" ? l.spiceLevel : "", l.notes ? `“${l.notes}”` : ""].filter(Boolean).length > 0 && (
                    <p className="text-xs text-muted">{[...l.addonNames, l.spiceLevel && l.spiceLevel !== "No Pepper" ? l.spiceLevel : "", l.notes ? `“${l.notes}”` : ""].filter(Boolean).join(" · ")}</p>
                  )}
                  <div className="mt-1.5 flex items-center justify-between">
                    <div className="flex items-center rounded-full ring-1 ring-line">
                      <button type="button" aria-label={`One less ${l.name}`} onClick={() => setQuantity(l.key, l.quantity - 1)} className="flex h-8 w-8 items-center justify-center">
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-5 text-center text-sm font-bold tabular-nums">{l.quantity}</span>
                      <button type="button" aria-label={`One more ${l.name}`} onClick={() => setQuantity(l.key, l.quantity + 1)} className="flex h-8 w-8 items-center justify-center">
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="font-bold">{money(l.unitPrice * l.quantity)}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {modes.length > 1 && (
            <div className="grid grid-cols-2 gap-2">
              {modes.map((m) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => setPicked(m)} className={`rounded-2xl px-3 py-3 text-sm font-bold ring-1 ${mode === m ? "bg-ink text-white ring-ink" : "bg-white ring-line"}`}>
                  {m === "pickup" ? "Pickup" : "Delivery"}
                </button>
              ))}
            </div>
          )}
          {mode === "pickup" && <p className="-mt-2 text-sm text-muted">Collect from {kitchen.name}{kitchen.address ? `, ${kitchen.address}` : ""}. Pickup orders are paid first, by mobile money.</p>}

          <div className="space-y-1.5 rounded-2xl bg-gray-50 p-4 text-sm">
            {quote ? (
              <>
                {sum("Food", money(quote.subtotal))}
                {mode === "delivery" && sum("Delivery", money(quote.deliveryFee || 0))}
                {quote.tax > 0 && sum("Tax", money(quote.tax))}
                {quote.discount > 0 && sum("Discount", `-${money(quote.discount)}`, false, "text-aura-dark")}
                {sum("Total", money(quote.total), true)}
              </>
            ) : (
              <>
                {sum("Food", quoting ? "…" : money(basketTotal(basket)), true)}
                {mode === "delivery" && <p className="text-xs text-muted">{fromFee != null ? `Delivery from ${money(fromFee)}, set by ${kitchen.name} for your area.` : `Delivery fee set by ${kitchen.name} for your area.`} Taxes are added at checkout.</p>}
              </>
            )}
            <p className="flex items-center gap-1.5 pt-1 text-xs text-muted">
              <Banknote className="h-3.5 w-3.5" />
              {mode === "dine-in" ? "Pay the server when your food comes." : mode === "delivery" ? "Pay on delivery, in cash." : "You pay the kitchen directly. AuraEats never charges your card."}
            </p>
          </div>

          {mode === "dine-in" && <Dropdown label="Payment" showLabel value={cash} options={[{ value: "cod-usd", label: "Cash in US$ (pay the server)" }, { value: "cod-lrd", label: "Cash in L$ (pay the server)" }]} onChange={setCash} />}

          {mode !== "dine-in" && !signedIn && (
            <p className="rounded-2xl bg-aura/10 px-4 py-3 text-sm text-aura-deep">Sign in with Google to order for {mode}. Then add your details{mode === "delivery" ? " and address" : " and pickup time"}.</p>
          )}

          {mode !== "dine-in" && signedIn && (
            <div className="space-y-4">
              <h3 className="text-base font-extrabold">Checkout</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Your name">
                  <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} autoComplete="name" className={inputClass} />
                </Field>
                <Field label="Phone" hint={phone && !phoneOk ? "Enter a valid phone number." : "The kitchen calls only if needed."}>
                  <input type="tel" value={phone} maxLength={25} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" placeholder="077 000 0000" className={inputClass} />
                </Field>
              </div>

              {mode === "delivery" && (
                <div className="space-y-2">
                  <span className="block text-sm font-bold">Delivery address</span>
                  {place ? (
                    <div className="flex items-start gap-3 rounded-2xl p-3 ring-1 ring-line">
                      <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-flash" />
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="font-semibold">{place.address || "Pin on the map"}</p>
                        {place.area && <p className="text-muted">{place.area}</p>}
                      </div>
                      <button type="button" className="text-sm font-bold text-aura-dark" onClick={() => setPicking(true)}>
                        Change
                      </button>
                    </div>
                  ) : (
                    <Button tone="secondary" className="w-full" onClick={() => setPicking(true)}>
                      <MapPin className="h-4 w-4" /> Choose your address on the map
                    </Button>
                  )}
                  {place && (
                    <Field label="Directions for the rider (optional)">
                      <input value={address} maxLength={300} onChange={(e) => setAddress(e.target.value)} placeholder="House, street, landmark" className={inputClass} />
                    </Field>
                  )}
                </div>
              )}

              {mode === "pickup" && (
                <>
                  <Dropdown
                    label="Pickup time"
                    showLabel
                    value={when}
                    placeholder="Choose a pickup time"
                    options={[{ value: "asap", label: "As soon as it's ready" }, ...slots]}
                    onChange={setWhen}
                  />
                  {quote && !momo && (
                    <p className="rounded-2xl bg-deal-soft px-4 py-3 text-sm text-deal">
                      {kitchen.name} hasn't set up mobile money yet, so it can't take paid pickup orders online.{!scanned && " Choose delivery instead, or order at the restaurant."}
                    </p>
                  )}
                  {momo && (
                    <div className="rounded-2xl bg-gold/15 p-4 text-sm ring-1 ring-gold/40">
                      <p className="font-bold">Pay with {payLabel[momo.network] || "mobile money"}</p>
                      <p className="text-ink/75">
                        After you place the order, send the total to <b>{momo.recipientName}</b>. You'll get a payment reference to put in the message, and {kitchen.name} starts cooking once the money arrives.
                      </p>
                    </div>
                  )}
                </>
              )}

              {mode === "delivery" && <Dropdown label="Payment" showLabel value={cash} options={[{ value: "cod-usd", label: "Cash on delivery (US$)" }, { value: "cod-lrd", label: "Cash on delivery (L$)" }]} onChange={setCash} />}
            </div>
          )}
        </div>
      )}
      {picking && (
        <Suspense fallback={null}>
          <PlacePicker title="Where should we deliver?" initial={place?.coords || null} onClose={() => setPicking(false)} onChoose={choosePlace} />
        </Suspense>
      )}
    </Dialog>
  );
}
