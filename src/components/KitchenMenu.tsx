import { useRef, useState } from "react";
import { Flame, Plus, Star, Trash2, Upload, X } from "lucide-react";
import { command, friendly } from "../lib/api";
import { menuSections, money, photoOf, type Choice, type Dish, type OptionGroup, type Row } from "../lib/eats";
import { uploadKitchenPhoto } from "../lib/upload";
import { Dialog } from "./Pickers";
import { Button, Field, Notice, Photo, Switch, inputClass } from "./forms";
import { toast } from "./Toast";
import { Empty } from "./ui";

const SUGGESTED = ["Starters", "Mains", "Rice dishes", "Soups", "Grills", "Sides", "Desserts", "Drinks"];
const SPICES = ["No Pepper", "Mild", "Medium", "Hot"];
const newId = (p: string) => `${p}${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;

export function MenuManager({ kitchenId, menu, categoryOrder, canManage, onChanged }: { kitchenId: string; menu: Row[]; categoryOrder?: string[]; canManage: boolean; onChanged: () => void }) {
  const [editing, setEditing] = useState<Row | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const sections = menuSections(menu as Dish[], categoryOrder);
  const categories = [...new Set([...sections.map(([c]) => c).filter((c) => c !== "Menu"), ...SUGGESTED])];

  // Sold out / back on, straight from the list.
  const flip = async (d: Row) => {
    setToggling(d.id);
    try {
      await command(`/v1/business/${encodeURIComponent(kitchenId)}/menu`, { ...dishBody(d), isAvailable: d.isAvailable === false });
      toast(d.isAvailable === false ? `${d.name} is back on the menu` : `${d.name} marked sold out`);
      onChanged();
    } catch (e) {
      toast(friendly(e));
    } finally {
      setToggling(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          {menu.length} {menu.length === 1 ? "dish" : "dishes"}. Guests see dishes that are on; switch one off when it sells out.
        </p>
        {canManage && (
          <Button className="bg-flash hover:bg-flash-dark" onClick={() => setEditing({})}>
            <Plus className="h-4 w-4" /> Add a dish
          </Button>
        )}
      </div>
      {!menu.length && (
        <Empty title="Add your first dish">
          Add each dish with a photo, a price and how long it takes. Drinks too.
          {canManage && (
            <Button className="mt-4 bg-flash hover:bg-flash-dark" onClick={() => setEditing({})}>
              <Plus className="h-4 w-4" /> Add a dish
            </Button>
          )}
        </Empty>
      )}
      {sections.map(([name, dishes]) => (
        <section key={name}>
          <h3 className="mb-2 font-extrabold">{name}</h3>
          <div className="divide-y divide-line overflow-hidden rounded-2xl bg-white ring-1 ring-line">
            {dishes.map((d) => (
              <div key={d.id} className="flex items-center gap-3 p-3">
                <button type="button" disabled={!canManage} onClick={() => setEditing(d)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <Photo src={photoOf(d)} alt="" className={`h-14 w-14 shrink-0 rounded-xl ${d.isAvailable === false ? "opacity-40 grayscale" : ""}`} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 font-bold">
                      <span className="truncate">{d.name}</span>
                      {d.isChefSpecial && <Star className="h-3.5 w-3.5 shrink-0 fill-gold text-gold" />}
                      {d.isPopular && <Flame className="h-3.5 w-3.5 shrink-0 text-flash" />}
                    </span>
                    <span className="block text-sm text-muted">
                      {money(d.price)} · {d.prepTimeMinutes || 15} min{d.isAvailable === false ? " · Sold out" : ""}
                    </span>
                  </span>
                </button>
                {canManage && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={d.isAvailable !== false}
                    aria-label={`${d.name} on the menu`}
                    disabled={toggling === d.id}
                    onClick={() => void flip(d)}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50 ${d.isAvailable !== false ? "bg-aura" : "bg-gray-300"}`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${d.isAvailable !== false ? "left-5.5" : "left-0.5"}`} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
      {editing && <DishEditor kitchenId={kitchenId} dish={editing} categories={categories} onClose={() => setEditing(null)} onSaved={() => (setEditing(null), onChanged())} />}
    </div>
  );
}

/** Everything the server keeps for a dish, so a quick change doesn't drop the rest. */
function dishBody(d: Row) {
  return {
    id: d.id,
    name: String(d.name || "").trim(),
    price: Number(d.price),
    description: d.description || "",
    category: d.category || "",
    images: d.images?.length ? d.images : d.image ? [d.image] : [],
    isAvailable: d.isAvailable !== false,
    isPopular: d.isPopular === true,
    isChefSpecial: d.isChefSpecial === true,
    prepTimeMinutes: Number(d.prepTimeMinutes) || 15,
    availableAddons: (d.availableAddons || []).map((a: Choice) => ({ ...a, price: Math.min(10000, Number(a.price) || 0) })),
    optionGroups: (d.optionGroups || []).map((g: OptionGroup) => ({ ...g, maxSelect: g.minSelect >= 1 ? Math.max(1, Math.min(g.maxSelect, g.options.length)) : Math.min(g.maxSelect || g.options.length, g.options.length), options: g.options.map((o) => ({ ...o, price: Math.min(10000, Number(o.price) || 0) })) })),
    availableSpiceLevels: d.availableSpiceLevels || [],
  };
}

function DishEditor({ kitchenId, dish, categories, onClose, onSaved }: { kitchenId: string; dish: Row; categories: string[]; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState<Row>(() => ({ isAvailable: true, prepTimeMinutes: 15, availableAddons: [], optionGroups: [], availableSpiceLevels: [], ...dish, price: dish.price ?? "" }));
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(crypto.randomUUID());
  const file = useRef<HTMLInputElement>(null);
  const patch = (p: Row) => setD((o) => ({ ...o, ...p }));
  const images: string[] = d.images?.length ? d.images : d.image ? [d.image] : [];
  const addons: Choice[] = d.availableAddons || [];
  const groups: OptionGroup[] = d.optionGroups || [];
  const spices: string[] = d.availableSpiceLevels || [];

  const upload = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setUploading(0);
    try {
      const url = await uploadKitchenPhoto(kitchenId, f, setUploading);
      patch({ images: [...images, url].slice(0, 8) });
    } catch (e) {
      setError(friendly(e));
    } finally {
      setUploading(null);
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = dishBody({ ...d, images, availableAddons: addons.filter((a) => a.name.trim()), optionGroups: groups.map((g) => ({ ...g, options: g.options.filter((o) => o.name.trim()) })).filter((g) => g.name.trim() && g.options.length) });
      if (!d.id) delete (body as Row).id;
      await command(`/v1/business/${encodeURIComponent(kitchenId)}/menu`, body, d.id ? undefined : key.current);
      toast(d.id ? "Dish saved" : `${body.name} added to the menu`);
      onSaved();
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  const price = Number(d.price);
  const valid = String(d.name || "").trim() && d.price !== "" && Number.isFinite(price) && price >= 0;

  return (
    <Dialog
      title={d.id ? "Edit dish" : "Add a dish"}
      wide
      onClose={() => !busy && uploading === null && onClose()}
      footer={
        <>
          <Notice error={error} />
          <Button className="w-full bg-flash py-3 hover:bg-flash-dark" disabled={busy || uploading !== null || !valid} onClick={save}>
            {busy ? "Saving…" : d.id ? "Save dish" : "Add to menu"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <section className="space-y-2">
          <span className="block text-sm font-semibold">Photos</span>
          <div className="grid grid-cols-4 gap-2">
            {images.map((src, i) => (
              <div key={src} className="relative aspect-square overflow-hidden rounded-xl ring-1 ring-line">
                <Photo src={src} alt={`Photo ${i + 1}`} className="h-full w-full" />
                <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => patch({ images: images.filter((x) => x !== src) })} className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 shadow">
                  <X className="h-3.5 w-3.5" />
                </button>
                {i === 0 && <span className="absolute inset-x-0 bottom-0 bg-ink/60 py-0.5 text-center text-[10px] font-bold text-white">Main</span>}
              </div>
            ))}
            {uploading !== null ? (
              <div className="flex aspect-square items-center justify-center rounded-xl bg-gray-50 text-xs font-semibold text-muted ring-1 ring-line">{uploading}%</div>
            ) : (
              images.length < 8 && (
                <button type="button" onClick={() => file.current?.click()} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line text-xs font-semibold text-muted hover:border-flash hover:text-flash-dark">
                  <Upload className="h-5 w-5" /> Add photo
                </button>
              )
            )}
          </div>
          <input
            ref={file}
            hidden
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={(e) => {
              void upload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </section>
        <Field label="Dish name">
          <input autoFocus={!d.id} maxLength={120} value={d.name || ""} onChange={(e) => patch({ name: e.target.value })} placeholder="e.g. Jollof rice with chicken" className={inputClass} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price (US$)">
            <input inputMode="decimal" value={d.price} onChange={(e) => patch({ price: e.target.value.replace(/[^\d.]/g, "") })} placeholder="5.00" className={inputClass} />
          </Field>
          <Field label="Cooking time (minutes)" hint="Suggested wait when you confirm.">
            <input inputMode="numeric" value={d.prepTimeMinutes ?? ""} onChange={(e) => patch({ prepTimeMinutes: Math.min(240, Number(e.target.value.replace(/\D/g, "")) || 0) })} className={inputClass} />
          </Field>
        </div>
        <Field label="Section">
          <input list="dish-sections" maxLength={80} value={d.category || ""} onChange={(e) => patch({ category: e.target.value })} placeholder="e.g. Mains" className={inputClass} />
          <datalist id="dish-sections">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <div className="flex flex-wrap gap-1.5">
          {categories.slice(0, 10).map((c) => (
            <button key={c} type="button" aria-pressed={d.category === c} onClick={() => patch({ category: c })} className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${d.category === c ? "bg-ink text-white ring-ink" : "bg-white ring-line"}`}>
              {c}
            </button>
          ))}
        </div>
        <Field label="Description (optional)">
          <textarea rows={2} maxLength={2000} value={d.description || ""} onChange={(e) => patch({ description: e.target.value })} placeholder="What's in it, portion size" className={inputClass} />
        </Field>
        <div className="space-y-2">
          <Switch label="On the menu" hint="Switch off when it sells out." checked={d.isAvailable !== false} onChange={(v) => patch({ isAvailable: v })} />
          <Switch label="Popular" hint="Shows near the top of your menu." checked={d.isPopular === true} onChange={(v) => patch({ isPopular: v })} />
          <Switch label="Chef's special" checked={d.isChefSpecial === true} onChange={(v) => patch({ isChefSpecial: v })} />
        </div>

        <section className="space-y-2 rounded-2xl bg-gray-50 p-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold">Extras guests can add</span>
            <Button tone="ghost" className="px-2 py-1 text-xs" onClick={() => patch({ availableAddons: [...addons, { id: newId("x"), name: "", price: 0 }] })}>
              <Plus className="h-3.5 w-3.5" /> Extra
            </Button>
          </div>
          {!addons.length && <p className="text-xs text-muted">For example: extra chicken $2, fried plantain $1.</p>}
          {addons.map((a, i) => (
            <ChoiceRow key={a.id} value={a} onChange={(v) => patch({ availableAddons: addons.map((x, n) => (n === i ? v : x)) })} onRemove={() => patch({ availableAddons: addons.filter((_, n) => n !== i) })} />
          ))}
        </section>

        <section className="space-y-2 rounded-2xl bg-gray-50 p-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold">Choices (size, side, protein)</span>
            <Button tone="ghost" className="px-2 py-1 text-xs" onClick={() => patch({ optionGroups: [...groups, { id: newId("g"), name: "", minSelect: 1, maxSelect: 1, options: [{ id: newId("o"), name: "", price: 0 }] }] })}>
              <Plus className="h-3.5 w-3.5" /> Choice
            </Button>
          </div>
          {!groups.length && <p className="text-xs text-muted">For example: Size: Small $0, Large $2. Guests must pick one.</p>}
          {groups.map((g, gi) => {
            const set = (p: Partial<OptionGroup>) => patch({ optionGroups: groups.map((x, n) => (n === gi ? { ...x, ...p } : x)) });
            return (
              <div key={g.id} className="space-y-2 rounded-xl bg-white p-3 ring-1 ring-line">
                <div className="flex gap-2">
                  <input value={g.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Size" aria-label="Choice name" className={inputClass} />
                  <Button tone="ghost" aria-label="Remove choice" className="px-2" onClick={() => patch({ optionGroups: groups.filter((_, n) => n !== gi) })}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold">
                  <input type="checkbox" checked={g.minSelect >= 1} onChange={(e) => set({ minSelect: e.target.checked ? 1 : 0 })} /> Guests must choose one
                </label>
                {g.options.map((o, oi) => (
                  <ChoiceRow
                    key={o.id}
                    value={o}
                    onChange={(v) => set({ options: g.options.map((x, n) => (n === oi ? v : x)) })}
                    onRemove={g.options.length > 1 ? () => set({ options: g.options.filter((_, n) => n !== oi) }) : undefined}
                  />
                ))}
                <Button tone="ghost" className="px-2 py-1 text-xs" onClick={() => set({ options: [...g.options, { id: newId("o"), name: "", price: 0 }] })}>
                  <Plus className="h-3.5 w-3.5" /> Option
                </Button>
              </div>
            );
          })}
        </section>

        <section className="space-y-2">
          <span className="block text-sm font-bold">Pepper levels guests can choose (optional)</span>
          <div className="flex flex-wrap gap-2">
            {SPICES.map((s) => {
              const on = spices.includes(s);
              return (
                <button key={s} type="button" aria-pressed={on} onClick={() => patch({ availableSpiceLevels: on ? spices.filter((x) => x !== s) : SPICES.filter((x) => x === s || spices.includes(x)) })} className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 ${on ? "bg-ink text-white ring-ink" : "bg-white ring-line"}`}>
                  {s}
                </button>
              );
            })}
          </div>
          {spices.length > 0 && !spices.includes("No Pepper") && <p className="text-xs text-deal">Include "No Pepper" so guests who don't choose still get a valid order.</p>}
        </section>
      </div>
    </Dialog>
  );
}

function ChoiceRow({ value, onChange, onRemove }: { value: Choice; onChange: (v: Choice) => void; onRemove?: () => void }) {
  return (
    <div className="flex gap-2">
      <input value={value.name} maxLength={100} onChange={(e) => onChange({ ...value, name: e.target.value })} placeholder="Name" aria-label="Option name" className={inputClass} />
      <input inputMode="decimal" value={String(value.price)} onChange={(e) => onChange({ ...value, price: e.target.value.replace(/[^\d.]/g, "") as unknown as number })} aria-label="Extra price in US$" className={`${inputClass} !w-24 shrink-0`} />
      {onRemove && (
        <Button tone="ghost" aria-label="Remove" className="px-2" onClick={onRemove}>
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}
