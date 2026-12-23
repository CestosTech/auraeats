import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ChefHat, ClipboardList, Copy, ExternalLink, MapPin, MessageCircle, Plus, QrCode, Settings, Upload, UserPlus, UtensilsCrossed, X } from "lucide-react";
import { command, friendly, useRemote } from "../lib/api";
import { requireLogin } from "../lib/auth";
import { enc, type Row } from "../lib/eats";
import { rememberKitchens } from "../lib/myKitchen";
import { kitchenUrl } from "../lib/qr";
import { kitchensSite } from "../lib/site";
import { Link, navigate, useKept } from "../lib/router";
import { useSeo } from "../lib/seo";
import { uploadKitchenPhoto } from "../lib/upload";
import { Dialog } from "../components/Pickers";
import { Busy, Button, Field, Notice, Photo, Status, Switch, inputClass, label } from "../components/forms";
import { OrdersBoard } from "../components/KitchenOrders";
import { KitchenAlerts } from "../components/PushCard";
import { MenuManager } from "../components/KitchenMenu";
import { TablesManager } from "../components/KitchenTables";
import { toast } from "../components/Toast";
import { Empty, SignInGate } from "../components/ui";
import type { Place } from "../lib/maps";

const PlacePicker = lazy(() => import("../components/PlacePicker"));

export function KitchenPage({ id, create }: { id?: string; create?: boolean }) {
  useSeo({
    title: id ? "Your kitchen" : "AuraEats for kitchens",
    path: id ? undefined : "/kitchen",
    noindex: !!id,
    description: id ? undefined : "Put your restaurant on AuraEats: list your menu, print a QR code for each table, take orders and give every guest a wait time.",
  });
  return (
    <SignInGate reason="Sign in with the Google account you'll use for your kitchen. Your team can join later with an invitation.">
      <KitchenHome id={id} create={create} />
    </SignInGate>
  );
}

function KitchenHome({ id, create }: { id?: string; create?: boolean }) {
  const portals = useRemote<{ associations: Row[] }>("/v1/portals");
  const [register, setRegister] = useState(!!create);
  const kitchens = (portals.data?.associations || []).filter((a) => a.kind === "restaurant");
  useEffect(() => {
    if (portals.data) rememberKitchens(portals.data.associations || []);
  }, [portals.data]);
  // kitchens.auralr.com opens on the workspace: with one kitchen, go straight into it.
  // (The "All kitchens" page, /kitchen, still lists them.)
  const only = kitchens.length === 1 ? kitchens[0].merchantId : null;
  useEffect(() => {
    if (kitchensSite && !id && !create && only && location.pathname === "/") navigate(`/kitchen/${enc(only)}`, { replace: true });
  }, [only, id, create]);

  if (id) {
    if (portals.loading && !portals.data) return <Busy />;
    const mine = kitchens.find((a) => a.merchantId === id);
    if (!mine)
      return (
        <Empty title="Kitchen not found">
          <p>You aren't on this kitchen's team, or it was removed.</p>
          <Link href="/kitchen" className="mt-3 inline-block font-bold text-aura-dark underline">
            Your kitchens
          </Link>
        </Empty>
      );
    return <Workspace key={id} id={id} />;
  }

  return (
    <div className="space-y-5">
      <section className="flex flex-col gap-4 rounded-3xl bg-aura-deep p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <p className="text-xs font-bold tracking-widest text-gold uppercase">AuraEats for kitchens</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight">Your kitchens</h1>
          <p className="mt-1 max-w-lg text-white/80">List your menu, put a QR code on every table, and take orders with a wait time for each guest.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button className="bg-gold text-ink hover:bg-gold/90" onClick={() => setRegister(true)}>
            <Plus className="h-4 w-4" /> Create a kitchen
          </Button>
          <Link href="/join">
            <Button tone="secondary">Join with an invitation</Button>
          </Link>
        </div>
      </section>
      <Notice error={portals.error} retry={portals.reload} />
      {portals.loading && !portals.data ? (
        <Busy />
      ) : kitchens.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {kitchens.map((a) => (
            <Link key={a.merchantId} href={`/kitchen/${enc(a.merchantId)}`} className="group flex flex-col gap-3 rounded-2xl bg-white p-5 ring-1 ring-line hover:ring-flash">
              <span className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-flash/10">
                  <ChefHat className="h-6 w-6 text-flash" />
                </span>
                <span>
                  <strong className="block text-lg">{a.name}</strong>
                  <Status status={a.businessStatus || a.status}>{label(a.businessStatus || a.status)}</Status>
                </span>
              </span>
              <span className="flex items-center gap-1 text-sm font-bold text-flash-dark">
                Open orders and menu <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          {[
            [UtensilsCrossed, "1. Create your kitchen", "Your name, phone, address and opening hours."],
            [ClipboardList, "2. List your menu", "Dishes and drinks with photos, prices and cooking times."],
            [QrCode, "3. Print table codes", "Guests scan, order and see how long their food will take."],
          ].map(([Icon, title, text]: any) => (
            <div key={title} className="rounded-2xl bg-white p-5 ring-1 ring-line">
              <Icon className="h-7 w-7 text-flash" />
              <h3 className="mt-2 font-extrabold">{title}</h3>
              <p className="text-sm text-muted">{text}</p>
            </div>
          ))}
        </div>
      )}
      {register && (
        <RegisterKitchen
          onClose={() => setRegister(false)}
          onCreated={(a) => {
            setRegister(false);
            portals.setData((d) => ({ ...d, associations: [...(d?.associations || []).filter((x) => x.merchantId !== a.merchantId), { kind: "restaurant", ...a }] }));
            portals.reload();
            navigate(`/kitchen/${enc(a.merchantId)}?tab=details`);
          }}
        />
      )}
    </div>
  );
}

function RegisterKitchen({ onClose, onCreated }: { onClose: () => void; onCreated: (a: Row) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(crypto.randomUUID());
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await command("/v1/portals/register", { kind: "restaurant", name: name.trim() }, key.current);
      onCreated(r.association);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog title="Create your kitchen" onClose={() => !busy && onClose()}>
      <div className="space-y-4">
        <Field label="Kitchen or restaurant name">
          <input
            autoFocus
            maxLength={100}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              key.current = crypto.randomUUID();
            }}
            className={inputClass}
            placeholder="e.g. Mama's Kitchen"
          />
        </Field>
        <p className="text-sm text-muted">Next, add your phone number and address. Then add your menu and tables.</p>
        <Notice error={error} />
        <Button className="w-full bg-flash hover:bg-flash-dark" disabled={busy || name.trim().length < 2} onClick={create}>
          {busy ? "Creating…" : "Continue"}
        </Button>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------- workspace

type Tab = "orders" | "menu" | "tables" | "details";

function Workspace({ id }: { id: string }) {
  // Orders arrive every few seconds; the board is the kitchen's main screen.
  const dash = useRemote<Row>(`/v1/business/${enc(id)}`, 5000);
  const initial = (new URLSearchParams(location.search).get("tab") as Tab) || "orders";
  const [tab, setTab] = useKept<Tab>("tab", initial);
  const [inviting, setInviting] = useState(false);
  const [toggling, setToggling] = useState(false);
  const d = dash.data;
  if (dash.loading && !d) return <Busy text="Opening your kitchen…" />;
  if (!d)
    return (
      <Empty title="Couldn't open this kitchen">
        <p>{dash.error}</p>
        <Button className="mt-4" onClick={dash.reload}>
          Try again
        </Button>
      </Empty>
    );
  const k = d.restaurant as Row;
  const menu: Row[] = d.menu || [];
  const orders: Row[] = d.orders || [];
  const canManage = d.canManage !== false;
  const waiting = orders.filter((o) => o.status === "received" && (o.orderType ?? "food") === "food").length;
  const steps = [
    { done: !d.profileRequired && !!k.coords, text: "Add your phone and address", tab: "details" as Tab },
    { done: menu.length > 0, text: "Add your first dish", tab: "menu" as Tab },
    { done: (k.diningTables || []).some((t: Row) => t.active), text: "Add tables and print QR codes", tab: "tables" as Tab },
    { done: k.isOpen === true, text: "Open for orders", tab: "details" as Tab },
  ];
  const setOpen = async (isOpen: boolean) => {
    setToggling(true);
    try {
      await command(`/v1/business/${enc(id)}/profile`, { isOpen });
      toast(isOpen ? "You're open for orders" : "Closed: guests can't order now");
      dash.reload();
    } catch (e) {
      toast(friendly(e));
    } finally {
      setToggling(false);
    }
  };
  const tabs: [Tab, string][] = [
    ["orders", waiting ? `Orders (${waiting})` : "Orders"],
    ["menu", `Menu (${menu.length})`],
    ["tables", "Tables & QR"],
    ["details", "Details"],
  ];

  return (
    <div className="space-y-4">
      <section className="flex flex-col gap-3 rounded-3xl bg-white p-4 ring-1 ring-line sm:flex-row sm:items-center sm:p-5">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-flash/10">
          {k.logoImage ? <Photo src={k.logoImage} alt="" className="h-full w-full" /> : <ChefHat className="h-7 w-7 text-flash" />}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-extrabold tracking-tight">{k.name}</h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <Status status={d.businessStatus}>{["active", "approved"].includes(d.businessStatus) ? "Live" : label(d.businessStatus)}</Status>
            {k.published && (
              <a href={kitchenUrl(id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-aura-dark">
                <ExternalLink className="h-3.5 w-3.5" /> See your menu
              </a>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-56">
            <Switch label={k.isOpen ? "Open for orders" : "Closed"} hint={k.isOpen ? "Guests can order now" : "Guests can't order"} checked={k.isOpen === true} disabled={toggling || !canManage || d.profileRequired} onChange={(v) => void setOpen(v)} />
          </div>
          {canManage && (
            <Button tone="secondary" aria-label="Invite your team" onClick={() => setInviting(true)}>
              <UserPlus className="h-4 w-4" />
            </Button>
          )}
        </div>
      </section>

      {steps.some((s) => !s.done) && (
        <section className="rounded-2xl bg-gold/10 p-4 ring-1 ring-gold/40">
          <h2 className="font-extrabold">Get ready for your first order</h2>
          <ol className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {steps.map((s) => (
              <li key={s.text}>
                <button type="button" onClick={() => setTab(s.tab)} className="flex items-center gap-2 text-left text-sm">
                  <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${s.done ? "bg-aura text-white" : "ring-2 ring-gray-300"}`}>{s.done && <Check className="h-3.5 w-3.5" />}</span>
                  <span className={s.done ? "text-muted line-through" : "font-semibold"}>{s.text}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      <nav aria-label="Kitchen" className="scroll-row -m-1 flex gap-2 overflow-x-auto p-1">
        {tabs.map(([t, text]) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ring-1 transition ${tab === t ? "bg-ink text-white ring-ink" : "bg-white ring-line hover:ring-ink"}`}>
            {text}
          </button>
        ))}
      </nav>
      <Notice error={d && dash.error ? dash.error : null} retry={dash.reload} />

      {tab === "orders" && <KitchenAlerts />}
      {tab === "orders" && <OrdersBoard kitchenId={id} orders={orders} loading={dash.loading} onChanged={(o) => (o ? dash.setData({ ...d, orders: orders.map((x) => (x.id === o.id ? o : x)) }) : null, dash.reload())} />}
      {tab === "menu" && <MenuManager kitchenId={id} menu={menu} categoryOrder={k.categoryOrder} canManage={canManage} onChanged={dash.reload} />}
      {tab === "tables" && <TablesManager key={k.diningTablesVersion ?? 0} kitchen={{ ...k, id }} canManage={canManage} onChanged={dash.reload} />}
      {tab === "details" && (
        <>
          <Details key={k.updatedAt || "k"} id={id} kitchen={k} required={d.profileRequired} canManage={canManage} onSaved={dash.reload} />
          {canManage && <MobileMoney id={id} live={["active", "approved"].includes(d.businessStatus) && k.published !== false} />}
        </>
      )}
      {inviting && <TeamInvite kitchenId={id} onClose={() => setInviting(false)} />}
    </div>
  );
}

// ---------------------------------------------------------------- details

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function Details({ id, kitchen, required, canManage, onSaved }: { id: string; kitchen: Row; required: boolean; canManage: boolean; onSaved: () => void }) {
  const [k, setK] = useState<Row>({ openDays: DAYS, ...kitchen });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = (p: Row) => setK((o) => ({ ...o, ...p }));
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const body: Row = { name: k.name, cuisine: k.cuisine || "", tagline: k.tagline || "", phone: k.phone || "", address: k.address || "", heroImage: k.heroImage || "", logoImage: k.logoImage || "", openingTime: k.openingTime || "", closingTime: k.closingTime || "", openDays: k.openDays || DAYS };
      if (k.coords) body.coords = k.coords;
      if (k.neighborhood !== kitchen.neighborhood) body.neighborhood = k.neighborhood || "";
      const r = await command(`/v1/business/${enc(id)}/profile`, body);
      toast(r.autoApproved ? "Saved. Your kitchen is live!" : "Kitchen details saved");
      onSaved();
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  const photo = (field: "heroImage" | "logoImage", text: string, aspect: string) => (
    <div className="space-y-1.5">
      <span className="block text-sm font-semibold">{text}</span>
      <label className={`relative flex cursor-pointer items-center justify-center overflow-hidden rounded-2xl bg-gray-50 ring-1 ring-line hover:ring-flash ${aspect}`}>
        {k[field] ? <Photo src={k[field]} alt="" className="h-full w-full" /> : <span className="flex flex-col items-center gap-1 text-xs font-semibold text-muted"><Upload className="h-5 w-5" /> Upload</span>}
        {uploading === field && <span className="absolute inset-0 flex items-center justify-center bg-white/80 text-sm font-bold">Uploading…</span>}
        {k[field] && (
          <button type="button" aria-label={`Remove ${text}`} onClick={(e) => (e.preventDefault(), patch({ [field]: "" }))} className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 shadow">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <input
          hidden
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={!canManage || !!uploading}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setUploading(field);
            setError(null);
            try {
              patch({ [field]: await uploadKitchenPhoto(id, f, () => {}) });
            } catch (err) {
              setError(friendly(err));
            } finally {
              setUploading(null);
            }
          }}
        />
      </label>
    </div>
  );
  return (
    <div className="mx-auto max-w-2xl space-y-4 rounded-2xl bg-white p-4 ring-1 ring-line sm:p-6">
      {required && <p className="rounded-xl bg-gold/15 px-4 py-3 text-sm font-semibold text-amber-900">Add a contact phone and your address on the map to put your kitchen live.</p>}
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        {photo("heroImage", "Cover photo", "aspect-[21/9]")}
        {photo("logoImage", "Logo", "aspect-square")}
      </div>
      <Field label="Kitchen name">
        <input maxLength={100} value={k.name || ""} onChange={(e) => patch({ name: e.target.value })} className={inputClass} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Food you serve" hint="e.g. Liberian, Lebanese, grills">
          <input maxLength={200} value={k.cuisine || ""} onChange={(e) => patch({ cuisine: e.target.value })} className={inputClass} />
        </Field>
        <Field label="Phone" hint="+231 is added to local numbers.">
          <input type="tel" maxLength={30} value={k.phone || ""} onChange={(e) => patch({ phone: e.target.value })} className={inputClass} />
        </Field>
      </div>
      <Field label="Short line guests see (optional)">
        <input maxLength={160} value={k.tagline || ""} onChange={(e) => patch({ tagline: e.target.value })} placeholder="e.g. Home-style Liberian food since 2010" className={inputClass} />
      </Field>
      <div className="space-y-1.5">
        <span className="block text-sm font-semibold">Address</span>
        <button type="button" disabled={!canManage} onClick={() => setPicking(true)} className="flex w-full items-center gap-3 rounded-xl bg-white px-3.5 py-3 text-left text-sm ring-1 ring-line hover:ring-ink">
          <MapPin className={`h-5 w-5 shrink-0 ${k.coords ? "text-aura" : "text-muted"}`} />
          <span className="min-w-0 flex-1">{k.address || <span className="text-muted">Choose your kitchen on the map</span>}</span>
          <span className="text-xs font-bold text-aura-dark">{k.coords ? "Change" : "Choose"}</span>
        </button>
        {k.coords && (
          <input maxLength={300} value={k.address || ""} onChange={(e) => patch({ address: e.target.value })} aria-label="Address as guests see it" placeholder="Street and landmark" className={inputClass} />
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Opens at" hint="Leave both empty to use only the open switch.">
          <input type="time" value={k.openingTime || ""} onChange={(e) => patch({ openingTime: e.target.value })} className={inputClass} />
        </Field>
        <Field label="Closes at">
          <input type="time" value={k.closingTime || ""} onChange={(e) => patch({ closingTime: e.target.value })} className={inputClass} />
        </Field>
      </div>
      <div className="space-y-1.5">
        <span className="block text-sm font-semibold">Open on</span>
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map((day) => {
            const on = (k.openDays || DAYS).includes(day);
            return (
              <button key={day} type="button" aria-pressed={on} onClick={() => patch({ openDays: on ? (k.openDays || DAYS).filter((x: string) => x !== day) : DAYS.filter((x) => x === day || (k.openDays || DAYS).includes(x)) })} className={`rounded-full px-3 py-1.5 text-xs font-bold ring-1 ${on ? "bg-ink text-white ring-ink" : "bg-white ring-line"}`}>
                {day.slice(0, 3)}
              </button>
            );
          })}
        </div>
      </div>
      <Notice error={error} />
      {canManage && (
        <Button className="w-full bg-flash py-3 hover:bg-flash-dark" disabled={busy || !!uploading || String(k.name || "").trim().length < 2} onClick={save}>
          <Settings className="h-4 w-4" /> {busy ? "Saving…" : "Save kitchen details"}
        </Button>
      )}
      {picking && (
        <Suspense fallback={null}>
          <PlacePicker
            title="Where is your kitchen?"
            initial={k.coords || null}
            onClose={() => setPicking(false)}
            onChoose={(p: Place) => {
              patch({ coords: p.coords, address: p.address || k.address || "", neighborhood: p.area || k.neighborhood || "" });
              setPicking(false);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- team

/** The kitchen's MoMo number. Pickup orders are paid to it first, with the order's reference. */
function MobileMoney({ id, live }: { id: string; live: boolean }) {
  const [form, setForm] = useState<Row | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    command("/v1/live/studio", { kind: "food", merchantId: id })
      .then((r) => setForm(r.setup))
      .catch((e) => setError(friendly(e)));
  }, [id]);
  if (!form) return error ? <Notice error={error} /> : null;
  const set = (patch: Row) => setForm((f) => ({ ...f, ...patch }));
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await command("/v1/live/setup", { kind: "food", merchantId: id, momoNumber: form.momoNumber, recipientName: form.recipientName, network: form.network, commerceEnabled: form.commerceEnabled === true });
      set({ enabled: true });
      toast("Mobile money saved");
    } catch (e) {
      setError(friendly(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="mt-4 space-y-3 rounded-3xl bg-white p-5 ring-1 ring-line">
      <div>
        <h2 className="text-lg font-extrabold">Mobile money</h2>
        <p className="text-sm text-muted">
          Pickup orders are paid first, to this number, with the order's reference. You mark each one paid when the money arrives.{form.enabled ? "" : " Until you add it, guests can't order for pickup."}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Network">
          <select value={form.network} onChange={(e) => set({ network: e.target.value })} className={inputClass}>
            <option value="momo-mtn">MTN MoMo</option>
            <option value="orange-money">Orange Money</option>
          </select>
        </Field>
        <Field label="MoMo number">
          <input type="tel" value={form.momoNumber} maxLength={20} onChange={(e) => set({ momoNumber: e.target.value })} placeholder="088 000 0000" className={inputClass} />
        </Field>
        <Field label="Name on the account">
          <input value={form.recipientName} maxLength={100} onChange={(e) => set({ recipientName: e.target.value })} className={inputClass} />
        </Field>
      </div>
      <Notice error={error} />
      {!live && <p className="text-xs text-muted">You can save this once your kitchen is live.</p>}
      <Button disabled={saving || !live} onClick={save}>
        {saving ? "Saving…" : form.enabled ? "Save changes" : "Save mobile money"}
      </Button>
    </section>
  );
}

function TeamInvite({ kitchenId, onClose }: { kitchenId: string; onClose: () => void }) {
  const [contact, setContact] = useState("");
  const [invite, setInvite] = useState<Row | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useRemote<{ invitations: Row[] }>(`/v1/business/${enc(kitchenId)}/invitations`);
  const url = invite ? `${location.origin}/join?token=${enc(invite.token)}` : "";
  return (
    <Dialog title="Invite your team" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted">Waiters and cooks can see and confirm orders. Enter the email of their Google account; they sign in with it to join.</p>
        <Field label="Email">
          <input value={contact} onChange={(e) => setContact(e.target.value)} type="email" placeholder="name@gmail.com" className={inputClass} />
        </Field>
        <Button
          className="w-full"
          disabled={busy || !contact.trim()}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              const r = await command(`/v1/business/${enc(kitchenId)}/invitations`, { contact: contact.trim() });
              setInvite(r.invitation);
              list.reload();
            } catch (e) {
              setError(friendly(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Creating…" : "Create invitation link"}
        </Button>
        {invite && (
          <section className="space-y-2 rounded-2xl bg-aura/10 p-4">
            <strong className="block">Ready to share</strong>
            <p className="text-sm break-all">{url}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                tone="secondary"
                onClick={async () => {
                  await navigator.clipboard.writeText(url);
                  toast("Invitation link copied.");
                }}
              >
                <Copy className="h-4 w-4" /> Copy link
              </Button>
              <a className="inline-flex items-center gap-2 rounded-full bg-aura px-4 py-2.5 text-sm font-bold text-white" href={`https://wa.me/?text=${enc("Join our kitchen on AuraEats: " + url)}`} target="_blank" rel="noreferrer">
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </a>
            </div>
            <small className="text-muted">Expires {new Date(invite.expiresAt).toLocaleString()}</small>
          </section>
        )}
        <Notice error={error || list.error} />
        {(list.data?.invitations || []).map((i) => (
          <div key={i.id} className="flex items-center justify-between gap-3 rounded-xl bg-white p-3 ring-1 ring-line">
            <span>
              <strong className="block text-sm">{i.contact}</strong>
              <Status status={i.status}>{label(i.status)}</Status>
            </span>
            {i.status === "pending" && (
              <Button
                tone="danger"
                className="px-3 py-1.5 text-xs"
                onClick={async () => {
                  try {
                    await command(`/v1/business/${enc(kitchenId)}/invitations/${i.id}/revoke`, {});
                    list.reload();
                  } catch (e) {
                    setError(friendly(e));
                  }
                }}
              >
                Revoke
              </Button>
            )}
          </div>
        ))}
      </div>
    </Dialog>
  );
}

export function JoinPage() {
  useSeo({ title: "Join a kitchen team", noindex: true });
  const [value, setValue] = useState(() => new URLSearchParams(location.search).get("token") || "");
  const [preview, setPreview] = useState<Row | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!(await requireLogin("Sign in with the Google account that received the invitation."))) return;
    setBusy(true);
    setError(null);
    try {
      const token = value.includes("?") ? new URL(value).searchParams.get("token") : value.trim();
      const r = await command(preview ? "/v1/team-invitations/accept" : "/v1/team-invitations/preview", { token });
      if (preview) {
        toast(`You joined ${r.businessName}.`);
        navigate("/kitchen");
      } else setPreview(r.invitation);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mx-auto max-w-md space-y-4 rounded-2xl bg-white p-6 ring-1 ring-line">
      <h1 className="text-2xl font-extrabold">Join a kitchen team</h1>
      <p className="text-sm text-muted">Sign in with the Google account whose email received the invitation.</p>
      <Field label="Invitation link or code">
        <input
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setPreview(null);
          }}
          className={inputClass}
        />
      </Field>
      {preview && (
        <div className="rounded-xl bg-aura/10 p-4">
          <strong className="block text-lg">{preview.businessName}</strong>
          <Status status={preview.status}>{label(preview.status)}</Status>
        </div>
      )}
      <Notice error={error} />
      <Button className="w-full" disabled={busy || !value.trim()} onClick={go}>
        {busy ? "Please wait…" : preview ? "Accept invitation" : "Check invitation"}
      </Button>
    </section>
  );
}
