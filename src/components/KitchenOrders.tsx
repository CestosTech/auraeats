import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, Bell, BellOff, CheckCircle2, ChefHat, Clock, Minus, Phone, Plus, Timer, UtensilsCrossed, X } from "lucide-react";
import { command, friendly } from "../lib/api";
import { clock, enc, modeLabel, money, payLabel, shortId, stepOf, type Row, type Step } from "../lib/eats";
import { chime } from "../pages/Orders";
import { Dialog } from "./Pickers";
import { Button, Field, Notice, Photo, inputClass } from "./forms";
import { toast } from "./Toast";
import { Empty, useNow } from "./ui";

// The live order board: new orders arrive with a chime, the kitchen confirms
// each one with a wait time, then marks it ready and served (or collected).

const WAITS = [5, 10, 15, 20, 25, 30, 45, 60];
const ago = (iso: string, now: number) => {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`;
};

function useAlerts(orders: Row[]) {
  const [sound, setSound] = useState(() => localStorage.getItem("aura_eats_kitchen_sound") !== "off");
  const seen = useRef<Set<string> | null>(null);
  const fresh = orders.filter((o) => stepOf(o) === "new");
  useEffect(() => {
    const ids = new Set(fresh.map((o) => o.id));
    // The first load just remembers what is already waiting.
    if (seen.current) {
      const arrived = fresh.filter((o) => !seen.current!.has(o.id));
      if (arrived.length) {
        if (sound) chime();
        toast(arrived.length === 1 ? `New order${arrived[0].diningTable ? ` for ${arrived[0].diningTable.name}` : ""}` : `${arrived.length} new orders`);
        if (document.visibilityState !== "visible" && typeof Notification !== "undefined" && Notification.permission === "granted")
          new Notification("New AuraEats order", { body: arrived.map((o) => modeLabel(o)).join(", "), tag: "aura-eats-new-order" });
      }
    }
    seen.current = ids;
    // Waiting orders show in the tab title, so a kitchen on another tab sees them.
    const base = document.title.replace(/^\(\d+\) /, "");
    document.title = fresh.length ? `(${fresh.length}) ${base}` : base;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh.map((o) => o.id).join(",")]);
  // A gentle reminder every 30 seconds while an order waits for a reply.
  useEffect(() => {
    if (!sound || !fresh.length) return;
    const t = setInterval(chime, 30000);
    return () => clearInterval(t);
  }, [sound, fresh.length]);
  const toggle = () => {
    const next = !sound;
    setSound(next);
    localStorage.setItem("aura_eats_kitchen_sound", next ? "on" : "off");
    if (next) {
      chime();
      if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission();
    }
  };
  return { sound, toggle };
}

export function OrdersBoard({ kitchenId, orders, onChanged, loading }: { kitchenId: string; orders: Row[]; onChanged: (o?: Row) => void; loading: boolean }) {
  const now = useNow(1000);
  const food = useMemo(() => orders.filter((o) => (o.orderType ?? "food") === "food"), [orders]);
  const { sound, toggle } = useAlerts(food);
  const [view, setView] = useState<"live" | "past">("live");
  const columns: [Step, string][] = [
    ["new", "New"],
    ["cooking", "Cooking"],
    ["ready", "Ready"],
  ];
  const by = (s: Step) => food.filter((o) => stepOf(o) === s).sort((a, b) => (s === "cooking" ? Number(a.kitchenReadyAt) - Number(b.kitchenReadyAt) : Date.parse(a.createdAt) - Date.parse(b.createdAt)));
  const past = food.filter((o) => ["done", "cancelled"].includes(stepOf(o))).slice(0, 40);
  void kitchenId;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {(["live", "past"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 ${view === v ? "bg-ink text-white ring-ink" : "bg-white ring-line"}`}>
              {v === "live" ? "Live orders" : "Finished"}
            </button>
          ))}
        </div>
        <Button tone="secondary" className="py-2" onClick={toggle} aria-pressed={sound}>
          {sound ? <Bell className="h-4 w-4 text-flash" /> : <BellOff className="h-4 w-4" />} {sound ? "Sound on" : "Sound off"}
        </Button>
      </div>
      {view === "live" ? (
        <div className="grid gap-3 lg:grid-cols-3">
          {columns.map(([s, title]) => {
            const list = by(s);
            return (
              <section key={s} className="min-w-0 rounded-2xl bg-gray-100/70 p-2.5">
                <h3 className="mb-2 flex items-center justify-between px-1 text-sm font-extrabold">
                  {title}
                  <span className={`rounded-full px-2 py-0.5 text-xs ${s === "new" && list.length ? "bg-flash text-white" : "bg-white text-muted"}`}>{list.length}</span>
                </h3>
                <div className="space-y-2.5">
                  {list.map((o) => (
                    <Ticket key={o.id} order={o} now={now} onChanged={onChanged} />
                  ))}
                  {!list.length && <p className="rounded-xl bg-white/60 px-3 py-6 text-center text-xs text-muted">{loading ? "Loading…" : s === "new" ? "New orders appear here." : "Nothing here."}</p>}
                </div>
              </section>
            );
          })}
        </div>
      ) : past.length ? (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {past.map((o) => (
            <Ticket key={o.id} order={o} now={now} onChanged={onChanged} />
          ))}
        </div>
      ) : (
        <Empty title="No finished orders yet">Served, collected and cancelled orders show here.</Empty>
      )}
    </div>
  );
}

function Ticket({ order: o, now, onChanged }: { order: Row; now: number; onChanged: (o?: Row) => void }) {
  const s = stepOf(o);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [changing, setChanging] = useState(false);
  const [declining, setDeclining] = useState(false);
  const left = o.kitchenReadyAt ? Number(o.kitchenReadyAt) - now : 0;
  const run = async (path: string, body: Row, done: string) => {
    setBusy(true);
    setError(null);
    try {
      const r = await command(`/v1/orders/${enc(o.id)}/${path}`, { expectedVersion: o.version, ...body });
      toast(done);
      onChanged(r.order);
      return true;
    } catch (e) {
      setError(friendly(e));
      onChanged();
      return false;
    } finally {
      setBusy(false);
    }
  };
  const move = (status: string, done: string, extra: Row = {}) => run("transition", { status, ...extra }, done);
  // A pickup paid by mobile money: the kitchen marks it paid once the money shows in its account.
  const markPaid = async () => {
    setBusy(true);
    setError(null);
    try {
      await command(`/v1/orders/${enc(o.id)}/review`, { action: "mark_paid", expectedVersion: o.version });
      toast("Marked as paid");
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
      onChanged();
    }
  };
  const atTable = o.diningMode === "dine-in";
  const delivery = o.diningMode === "delivery";
  const lines: Row[] = o.items || [];
  return (
    <article className={`rounded-2xl bg-white p-3 shadow-sm ring-1 ${s === "new" ? "ring-flash/60" : s === "cooking" && left < 0 ? "ring-deal/50" : "ring-line"}`}>
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={`truncate text-base font-extrabold ${atTable ? "text-aura-deep" : ""}`}>{modeLabel(o)}</p>
          <p className="truncate text-xs text-muted">
            #{shortId(o.id)} · {o.customerName || "Guest"} · {ago(o.createdAt, now)}
          </p>
        </div>
        {s === "cooking" && (
          <span className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-sm font-extrabold tabular-nums ${left < 0 ? "bg-deal text-white" : left < 120000 ? "bg-gold/30 text-amber-900" : "bg-flash/10 text-flash-dark"}`}>
            <Timer className="h-4 w-4" />
            {left < 0 ? `+${clock(-left)} late` : clock(left)}
          </span>
        )}
        {s === "done" && <span className="rounded-full bg-aura/15 px-2 py-0.5 text-xs font-bold text-aura-deep">{atTable ? "Served" : "Collected"}</span>}
        {s === "cancelled" && <span className="rounded-full bg-deal-soft px-2 py-0.5 text-xs font-bold text-deal">Cancelled</span>}
      </header>
      <ul className="mt-2 space-y-1.5">
        {lines.map((l, i) => {
          const extras = [...(l.selectedAddons || []).map((a: Row) => a.name), l.selectedSpiceLevel && l.selectedSpiceLevel !== "No Pepper" ? l.selectedSpiceLevel : ""].filter(Boolean);
          return (
            <li key={l.cartItemId || i} className="flex gap-2 text-sm">
              <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md bg-ink px-1 text-xs font-extrabold text-white">{l.quantity}</span>
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{l.menuItem?.name}</span>
                {extras.length > 0 && <span className="block text-xs text-muted">{extras.join(" · ")}</span>}
                {l.specialInstructions && <span className="block text-xs font-semibold text-flash-dark">“{l.specialInstructions}”</span>}
              </span>
              {l.menuItem?.image && <Photo src={l.menuItem.image} alt="" className="h-9 w-9 shrink-0 rounded-md" />}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 flex items-center justify-between border-t border-line pt-2 text-xs text-muted">
        <span>
          <b className="text-sm text-ink">{money(o.total)}</b> · {payLabel[o.paymentMethod] || o.paymentMethod}
        </span>
        {o.customerPhone && (
          <a href={`tel:${o.customerPhone}`} className="inline-flex items-center gap-1 font-semibold text-aura-dark">
            <Phone className="h-3.5 w-3.5" /> Call
          </a>
        )}
      </p>
      {(o.scheduledFor || (delivery && o.deliveryAddress)) && (
        <p className="mt-1.5 text-xs font-semibold text-ink">
          {o.scheduledFor ? <>Pickup at {new Date(Number(o.scheduledFor)).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}</> : null}
          {delivery && o.deliveryAddress ? <>Deliver to {o.deliveryAddress}{o.deliveryArea ? `, ${o.deliveryArea}` : ""}</> : null}
        </p>
      )}
      {o.manualPayment && s !== "cancelled" && (
        o.paymentStatus === "confirmed_manual" ? (
          <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-aura/15 px-2 py-0.5 text-xs font-bold text-aura-deep">
            <CheckCircle2 className="h-3.5 w-3.5" /> Paid · {o.paymentReference}
          </p>
        ) : (
          <div className="mt-2 rounded-xl bg-gold/15 p-2.5 text-xs">
            <p>
              <b>Not paid yet.</b> Look for {money(o.total)} by {payLabel[o.manualPayment.network] || "mobile money"} with the reference <b className="font-mono">{o.paymentReference}</b>
              {o.paymentStatus === "receipt_uploaded" ? " (the customer sent a receipt)." : "."}
            </p>
            <Button tone="secondary" className="mt-2 w-full py-2" disabled={busy} onClick={() => void markPaid()}>
              <Banknote className="h-4 w-4" /> Payment received
            </Button>
          </div>
        )
      )}
      {s === "cancelled" && o.cancellationReason && <p className="mt-1 text-xs text-muted">Reason: {o.cancellationReason}</p>}
      <Notice error={error} />
      {s === "new" && (
        <div className="mt-2.5 grid grid-cols-[1fr_auto] gap-2">
          <Button className="bg-flash py-2.5 hover:bg-flash-dark" disabled={busy} onClick={() => setConfirming(true)}>
            <CheckCircle2 className="h-4 w-4" /> Confirm
          </Button>
          <Button tone="danger" className="py-2.5" disabled={busy} onClick={() => setDeclining(true)} aria-label="Decline order">
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}
      {s === "cooking" && (
        <div className="mt-2.5 grid grid-cols-[auto_1fr] gap-2">
          <Button tone="secondary" className="py-2.5" disabled={busy} onClick={() => setChanging(true)}>
            <Clock className="h-4 w-4" /> Time
          </Button>
          <Button className="py-2.5" disabled={busy} onClick={() => void move("plating", atTable ? "Marked ready to serve" : delivery ? "Ready for the rider" : "Marked ready to collect")}>
            <ChefHat className="h-4 w-4" /> Food is ready
          </Button>
        </div>
      )}
      {s === "ready" &&
        (delivery ? (
          <p className="mt-2.5 rounded-xl bg-gray-50 px-3 py-2 text-xs text-muted">Waiting for the delivery rider. Delivery is handled in the Aura app.</p>
        ) : (
          <Button className="mt-2.5 w-full py-2.5" disabled={busy} onClick={() => void move("completed", atTable ? "Served" : "Collected")}>
            <UtensilsCrossed className="h-4 w-4" /> {atTable ? "Served to the table" : "Collected"}
          </Button>
        ))}
      {confirming && (
        <WaitPicker
          title={`Confirm · ${modeLabel(o)}`}
          action="Confirm and start timer"
          suggested={Number(o.estimatedPreparationMinutes) || 15}
          busy={busy}
          onClose={() => setConfirming(false)}
          onPick={async (m) => (await move("preparing", `Confirmed · ${m} min`, { prepMinutes: m })) && setConfirming(false)}
        />
      )}
      {changing && (
        <WaitPicker
          title="Change the wait time"
          action="Update the timer"
          suggested={Math.max(1, Math.ceil(left / 60000)) + 5}
          help="Counted from now. The guest sees the new time straight away."
          busy={busy}
          onClose={() => setChanging(false)}
          onPick={async (m) => (await run("wait-time", { minutes: m }, `New wait time: ${m} min`)) && setChanging(false)}
        />
      )}
      {declining && <Decline busy={busy} onClose={() => setDeclining(false)} onDecline={async (reason) => (await move("cancelled", "Order declined", { reason })) && setDeclining(false)} />}
    </article>
  );
}

function WaitPicker({ title, action, suggested, help, busy, onClose, onPick }: { title: string; action: string; suggested: number; help?: string; busy: boolean; onClose: () => void; onPick: (m: number) => void }) {
  const [minutes, setMinutes] = useState(Math.min(180, Math.max(1, suggested)));
  const ready = new Date(Date.now() + minutes * 60000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return (
    <Dialog
      title={title}
      onClose={() => !busy && onClose()}
      footer={
        <Button className="w-full bg-flash py-3 hover:bg-flash-dark" disabled={busy} onClick={() => onPick(minutes)}>
          {busy ? "Saving…" : `${action} · ${minutes} min`}
        </Button>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-muted">{help || "How long until this order is ready? The guest sees a countdown."}</p>
        <div className="grid grid-cols-4 gap-2">
          {WAITS.map((m) => (
            <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)} className={`rounded-xl py-3 text-sm font-extrabold ring-1 ${minutes === m ? "bg-ink text-white ring-ink" : "bg-white ring-line hover:ring-ink"}`}>
              {m} min
            </button>
          ))}
        </div>
        <div className="flex items-center justify-center gap-4">
          <button type="button" aria-label="One minute less" disabled={minutes <= 1} onClick={() => setMinutes(minutes - 1)} className="flex h-11 w-11 items-center justify-center rounded-full ring-1 ring-line disabled:opacity-30">
            <Minus className="h-4 w-4" />
          </button>
          <span className="w-24 text-center">
            <span className="block text-3xl font-extrabold tabular-nums">{minutes}</span>
            <span className="text-xs text-muted">minutes · ready {ready}</span>
          </span>
          <button type="button" aria-label="One minute more" disabled={minutes >= 180} onClick={() => setMinutes(minutes + 1)} className="flex h-11 w-11 items-center justify-center rounded-full ring-1 ring-line disabled:opacity-30">
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>
    </Dialog>
  );
}

const REASONS = ["We're out of a dish in this order", "The kitchen is too busy right now", "We're closing soon"];
function Decline({ busy, onClose, onDecline }: { busy: boolean; onClose: () => void; onDecline: (reason: string) => void }) {
  const [reason, setReason] = useState(REASONS[0]);
  return (
    <Dialog
      title="Decline this order?"
      onClose={() => !busy && onClose()}
      footer={
        <Button tone="danger" className="w-full py-3" disabled={busy || reason.trim().length < 3} onClick={() => onDecline(reason.trim())}>
          {busy ? "Declining…" : "Decline order"}
        </Button>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-muted">The guest is told straight away, with your reason.</p>
        <div className="flex flex-wrap gap-2">
          {REASONS.map((r) => (
            <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={`rounded-full px-3 py-1.5 text-left text-xs font-semibold ring-1 ${reason === r ? "bg-ink text-white ring-ink" : "bg-white ring-line"}`}>
              {r}
            </button>
          ))}
        </div>
        <Field label="Reason">
          <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className={inputClass} />
        </Field>
      </div>
    </Dialog>
  );
}
