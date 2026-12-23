import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Banknote, Clock, Flame, MapPin, Minus, Plus, ShoppingBag, Sparkles, Star, Store, UtensilsCrossed } from "lucide-react";
import { ApiError, command, friendly, request } from "../lib/api";
import { authConfigured, ensureAccount, isGuest, requireLogin, useAuthState } from "../lib/auth";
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
  setTable,
  switchKitchen,
  useBasket,
  type Dish,
  type Kitchen,
  type Row,
  type Table,
} from "../lib/eats";
import { fullPhone, useContact } from "../lib/profile";
import { checkHere, rememberedHere, type Here } from "../lib/here";
import { openScanner } from "../components/Scanner";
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

      {(table || data.tableError) && (
        <div className={`flex items-center gap-3 rounded-2xl px-4 py-3 ${table ? "bg-aura/10 text-aura-deep" : "bg-deal-soft text-deal"}`}>
          <UtensilsCrossed className="h-5 w-5 shrink-0" />
          <p className="text-sm font-semibold">{table ? <>You're ordering for <b>{[table.area, table.name].filter(Boolean).join(" · ")}</b>. Your food comes to your table.</> : data.tableError}</p>
        </div>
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
      {checkout && mine && <Checkout kitchen={kitchen} tables={data.tables} table={table} fromCode={!!data.table} onClose={() => setCheckout(false)} />}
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

type Mode = "dine-in" | "pickup";

function Checkout({ kitchen, tables, table, fromCode, onClose }: { kitchen: Kitchen; tables: Table[]; table: Table | null; fromCode: boolean; onClose: () => void }) {
  const basket = useBasket();
  const { user, ready: authReady } = useAuthState();
  const contact = useContact(!!user);
  // Signed out? Diners at the restaurant (they scanned a table code, or their location matches
  // the kitchen) order as guests: an account is made quietly on this device. Anyone else signs in.
  const [guestFailed, setGuestFailed] = useState(false);
  const lines = basket?.kitchenId === kitchen.id ? basket.lines : [];
  const scanned = fromCode || scannedAt(basket, kitchen.id);
  const [here, setHere] = useState<Here | "checking" | null>(() => (rememberedHere(kitchen.id) ? "here" : null));
  const atRestaurant = scanned || here === "here";
  const signedIn = !!user && !user.isAnonymous;
  const canOrder = signedIn || atRestaurant;
  const locate = async () => {
    setHere("checking");
    setHere(await checkHere(kitchen));
  };
  const [mode, setMode] = useState<Mode>(table || tables.length ? "dine-in" : "pickup");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pay, setPay] = useState("cod-usd");
  const [quote, setQuote] = useState<Row | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const key = useRef(crypto.randomUUID());

  useEffect(() => {
    const c = contact.data?.details;
    if (c) {
      setName((v) => v || c.name || user?.displayName || "");
      setPhone((v) => v || c.phone || "");
    } else if (user?.displayName) setName((v) => v || user.displayName || "");
  }, [contact.data, user]);

  useEffect(() => {
    if (!authReady || user || !authConfigured || guestFailed || !lines.length || !atRestaurant) return;
    ensureAccount().catch((e) => {
      setGuestFailed(true);
      const code = String(e?.code || "");
      setError(/admin-restricted|operation-not-allowed/.test(code) ? "Ordering without an account isn't switched on yet. Sign in to order." : friendly(e));
    });
  }, [authReady, user, guestFailed, lines.length, atRestaurant]);

  const needsTable = mode === "dine-in" && tables.length > 0;
  // At the restaurant with a table chosen, the kitchen serves the table: no name or phone needed.
  const seated = atRestaurant && mode === "dine-in" && tables.length > 0 && !!table;
  const order = (): Row => ({
    orderType: "food",
    merchantId: kitchen.id,
    items: lines.map((l) => ({ itemId: l.dishId, quantity: l.quantity, ...(l.addons.length ? { addons: l.addons } : {}), ...(l.spiceLevel ? { spiceLevel: l.spiceLevel } : {}), ...(l.notes ? { notes: l.notes } : {}) })),
    diningMode: mode,
    ...(mode === "dine-in" && table ? { diningTableId: table.id } : {}),
    paymentMethod: pay,
    ...(seated
      ? { ...(name.trim() ? { customerName: name.trim() } : {}), ...(fullPhone(phone) ? { customerPhone: fullPhone(phone) } : {}) }
      : { customerName: name.trim(), customerPhone: fullPhone(phone) || phone.trim() }),
    tipMinor: 0,
  });

  // The server works out the real price; ask again whenever the basket changes.
  const signature = JSON.stringify([lines.map((l) => [l.key, l.quantity]), mode, table?.id, pay, !!user]);
  useEffect(() => {
    if (!user || !lines.length || (needsTable && !table)) {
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

  const place = async () => {
    if (!quote) return;
    setPlacing(true);
    setError(null);
    try {
      const r = await command("/v1/orders", { ...order(), expectedTotalMinor: quote.amountMinor }, key.current);
      clearLines();
      toast("Order sent to the kitchen");
      navigate(`/orders/${enc(r.order.id)}`);
    } catch (e: any) {
      setError(friendly(e));
      // A changed price needs a fresh quote and key.
      if (e?.code === "PRICE_CHANGED") key.current = crypto.randomUUID();
    } finally {
      setPlacing(false);
    }
  };

  const momo = quote?.payTo;
  const payOptions = [
    { value: "cod-usd", label: "Cash in US$ (pay the server)" },
    { value: "cod-lrd", label: "Cash in L$ (pay the server)" },
    ...(momo ? [{ value: momo.network, label: `${payLabel[momo.network] || "Mobile money"} to ${momo.recipientName}` }] : []),
  ];
  const phoneOk = !!fullPhone(phone);
  const ready = canOrder && !!user && !!quote && !quoting && (seated || (name.trim().length > 0 && phoneOk)) && (!needsTable || !!table) && lines.length > 0;
  const signIn = () => void requireLogin("Sign in to send your order to the kitchen. It takes a few seconds.");

  return (
    <Dialog
      title="Your order"
      wide
      onClose={() => !placing && onClose()}
      footer={
        <>
          <Notice error={error} />
          {!canOrder && lines.length > 0 ? (
            <>
              <div className="rounded-2xl bg-gold/15 p-3 text-sm ring-1 ring-gold/40">
                <p className="font-bold">At {kitchen.name}?</p>
                <p className="text-ink/75">
                  {here === "checking"
                    ? "Checking your location…"
                    : here === "away"
                      ? "You don't seem to be at the restaurant yet. Scan the code on your table, or sign in to order."
                      : here === "denied"
                        ? "Location is off for this site. Scan the code on your table, or sign in to order."
                        : here === "unavailable"
                          ? "We couldn't check your location. Scan the code on your table, or sign in to order."
                          : "Scan the code on your table, or check your location, to order without an account."}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button tone="secondary" onClick={openScanner}>
                    Scan table code
                  </Button>
                  {kitchen.coords && here !== "denied" && (
                    <Button tone="secondary" onClick={locate} disabled={here === "checking"}>
                      <MapPin className="h-4 w-4" /> {here === "away" || here === "unavailable" ? "Check again" : "Check my location"}
                    </Button>
                  )}
                </div>
              </div>
              <Button className="w-full bg-flash py-3.5 text-base hover:bg-flash-dark" onClick={signIn}>
                Sign in to order
              </Button>
            </>
          ) : user ? (
            <>
              <Button className="w-full bg-flash py-3.5 text-base hover:bg-flash-dark" disabled={!ready || placing} onClick={place}>
                {placing ? "Sending to the kitchen…" : quoting ? "Checking prices…" : quote ? `Place order · ${money(quote.total)}` : needsTable && !table ? "Choose your table" : "Place order"}
              </Button>
              {isGuest(user) && (
                <p className="text-center text-xs text-muted">
                  No account needed.{" "}
                  <button type="button" className="font-semibold text-aura-dark underline" onClick={() => void requireLogin("Sign in with Google to keep your orders on any device. Your basket stays as it is.")}>
                    Sign in with Google
                  </button>{" "}
                  to keep your orders on any device.
                </p>
              )}
            </>
          ) : !guestFailed && lines.length ? (
            <Button className="w-full bg-flash py-3.5 text-base hover:bg-flash-dark" disabled>
              Getting your order ready…
            </Button>
          ) : (
            <Button className="w-full bg-flash py-3.5 text-base hover:bg-flash-dark" disabled={!lines.length} onClick={signIn}>
              Sign in to order
            </Button>
          )}
        </>
      }
    >
      {!lines.length ? (
        <Empty title="Your basket is empty" icon={<ShoppingBag className="h-10 w-10 text-flash" strokeWidth={1.5} />}>
          Add dishes from the menu.
        </Empty>
      ) : (
        <div className="space-y-5">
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

          <div className="space-y-2">
            <span className="block text-sm font-bold">How are you eating?</span>
            <div className="grid grid-cols-2 gap-2">
              {(["dine-in", "pickup"] as Mode[]).map((m) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`rounded-2xl px-3 py-3 text-sm font-bold ring-1 ${mode === m ? "bg-ink text-white ring-ink" : "bg-white ring-line"}`}>
                  {m === "dine-in" ? "At a table" : "Pickup"}
                </button>
              ))}
            </div>
            {mode === "dine-in" && tables.length > 0 && (fromCode && table ? (
              <p className="text-sm text-muted">
                Table: <b className="text-ink">{[table.area, table.name].filter(Boolean).join(" · ")}</b>
              </p>
            ) : (
              <Dropdown label="Your table" showLabel value={table?.id || ""} placeholder="Choose your table" options={tables.map((t) => ({ value: t.id, label: [t.area, t.name].filter(Boolean).join(" · ") }))} onChange={(id) => setTable(tables.find((t) => t.id === id) || null)} />
            ))}
            {mode === "pickup" && <p className="text-sm text-muted">Collect from {kitchen.name}{kitchen.address ? `, ${kitchen.address}` : ""}. We'll tell you when it's ready.</p>}
          </div>

          {seated ? (
            <p className="flex items-center gap-2 rounded-2xl bg-aura/10 px-4 py-3 text-sm text-aura-dark">
              <UtensilsCrossed className="h-4 w-4 shrink-0" /> You're at the restaurant. Your food comes to {table?.name}. No name or phone needed.
            </p>
          ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Your name">
              <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} autoComplete="name" className={inputClass} />
            </Field>
            <Field label="Phone" hint={phone && !phoneOk ? "Enter a valid phone number." : "The kitchen calls only if needed."}>
              <input type="tel" value={phone} maxLength={25} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" placeholder="077 000 0000" className={inputClass} />
            </Field>
          </div>
          )}

          <Dropdown label="Payment" showLabel value={pay} options={payOptions} onChange={setPay} />

          <div className="space-y-1.5 rounded-2xl bg-gray-50 p-4 text-sm">
            {quote ? (
              <>
                <p className="flex justify-between">
                  <span>Food</span>
                  <span>{money(quote.subtotal)}</span>
                </p>
                {quote.tax > 0 && (
                  <p className="flex justify-between">
                    <span>Tax</span>
                    <span>{money(quote.tax)}</span>
                  </p>
                )}
                {quote.discount > 0 && (
                  <p className="flex justify-between text-aura-dark">
                    <span>Discount</span>
                    <span>-{money(quote.discount)}</span>
                  </p>
                )}
                <p className="flex justify-between border-t border-line pt-1.5 text-base font-extrabold">
                  <span>Total</span>
                  <span>{money(quote.total)}</span>
                </p>
              </>
            ) : (
              <p className="flex justify-between font-bold">
                <span>Food {user ? "" : "(the kitchen confirms the price)"}</span>
                <span>{quoting ? "…" : money(basketTotal(basket))}</span>
              </p>
            )}
            <p className="flex items-center gap-1.5 pt-1 text-xs text-muted">
              <Banknote className="h-3.5 w-3.5" /> You pay the kitchen directly. AuraEats never charges your card.
            </p>
          </div>
        </div>
      )}
    </Dialog>
  );
}
