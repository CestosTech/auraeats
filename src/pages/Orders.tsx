import { useEffect, useRef, useState } from "react";
import { Bell, CheckCircle2, ChefHat, ChevronRight, Clock, Receipt, UtensilsCrossed, XCircle } from "lucide-react";
import { command, friendly, useRemote } from "../lib/api";
import { useUser } from "../lib/auth";
import { clock, enc, modeLabel, money, payLabel, shortId, stepOf, type Row, type Step } from "../lib/eats";
import { enablePush, usePushState } from "../lib/push";
import { Link } from "../lib/router";
import { useSeo } from "../lib/seo";
import { Busy, Button, Notice, Photo } from "../components/forms";
import { confirmDialog, toast } from "../components/Toast";
import { Empty, SignInGate, useNow } from "../components/ui";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const timeOf = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

const stepText: Record<Step, string> = {
  new: "Waiting for the kitchen",
  cooking: "Being prepared",
  ready: "Ready",
  done: "Done",
  cancelled: "Cancelled",
};

export function OrdersPage() {
  useSeo({ title: "My orders", noindex: true });
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight">My orders</h1>
      <SignInGate guests reason="Your food orders and their wait times show here once you sign in or place an order.">
        <OrderList />
      </SignInGate>
    </div>
  );
}

function OrderList() {
  const list = useRemote<{ orders: Row[] }>("/v1/orders", 15000);
  const orders = (list.data?.orders || []).filter((o) => (o.orderType ?? "food") === "food");
  if (list.loading && !list.data) return <Busy />;
  if (!orders.length)
    return (
      <>
        <Notice error={list.error} retry={list.reload} />
        <Empty title="No orders yet" icon={<Receipt className="h-10 w-10 text-flash" strokeWidth={1.5} />}>
          Scan the QR code on your table, or open a kitchen, to order.
          <Link href="/" className="mt-3 block font-bold text-aura-dark underline">
            See kitchens
          </Link>
        </Empty>
      </>
    );
  return (
    <div className="space-y-2">
      <Notice error={list.error} retry={list.reload} />
      {orders.map((o) => {
        const step = stepOf(o);
        const live = step === "new" || step === "cooking" || step === "ready";
        return (
          <Link key={o.id} href={`/orders/${enc(o.id)}`} className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-line hover:ring-ink">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${live ? "bg-flash/10 text-flash-dark" : "bg-gray-100 text-muted"}`}>
              <ChefHat className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold">{o.restaurantName || "Kitchen"}</span>
              <span className="block truncate text-sm text-muted">
                {modeLabel(o)} · {money(o.total)} · {when(o.createdAt)}
              </span>
            </span>
            <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${live ? "bg-flash/10 text-flash-dark" : step === "cancelled" ? "bg-deal-soft text-deal" : "bg-aura/15 text-aura-deep"}`}>{stepText[step]}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
          </Link>
        );
      })}
    </div>
  );
}

export function OrderPage({ id }: { id: string }) {
  useSeo({ title: "Your order", noindex: true });
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <SignInGate guests reason="Sign in with the account you ordered with to follow this order.">
        <OrderView id={id} />
      </SignInGate>
    </div>
  );
}

/** A soft two-note chime, made in the browser (no sound file to download). */
export function chime() {
  try {
    const ctx = new AudioContext();
    [0, 0.18].forEach((at, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = i ? 1046 : 784;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.55);
    });
    setTimeout(() => void ctx.close(), 1200);
  } catch {
    /* no sound on this device */
  }
  navigator.vibrate?.([120, 80, 120]);
}

function OrderView({ id }: { id: string }) {
  const remote = useRemote<{ order: Row }>(`/v1/orders/${enc(id)}`, 5000);
  const order = remote.data?.order;
  const now = useNow(1000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last = useRef<string | null>(null);
  const user = useUser();
  const push = usePushState();

  // A chime when the kitchen confirms and when the food is ready.
  const step = order ? stepOf(order) : null;
  useEffect(() => {
    if (!step) return;
    if (last.current && last.current !== step && (step === "cooking" || step === "ready")) {
      chime();
      toast(step === "cooking" ? "The kitchen confirmed your order" : "Your food is ready");
    }
    last.current = step;
  }, [step]);

  if (remote.loading && !order) return <Busy text="Opening your order…" />;
  if (!order)
    return (
      <Empty title="Order not found">
        <p>{remote.error || "This order isn't on your account."}</p>
        <Link href="/orders" className="mt-3 inline-block font-bold text-aura-dark underline">
          My orders
        </Link>
      </Empty>
    );

  const cancel = async () => {
    if (!(await confirmDialog("Cancel this order?", "The kitchen hasn't started it yet, so nothing is lost.", "Cancel order"))) return;
    setBusy(true);
    setError(null);
    try {
      const r = await command(`/v1/orders/${enc(order.id)}/transition`, { status: "cancelled", expectedVersion: order.version, reason: "Cancelled by the customer" });
      remote.setData({ order: r.order });
      toast("Order cancelled");
    } catch (e) {
      setError(friendly(e));
      remote.reload();
    } finally {
      setBusy(false);
    }
  };

  const s = stepOf(order);
  const left = order.kitchenReadyAt ? Number(order.kitchenReadyAt) - now : 0;
  const total = (order.estimatedPreparationMinutes || 15) * 60000;
  const progress = s === "cooking" ? Math.min(1, Math.max(0.02, 1 - left / total)) : s === "ready" || s === "done" ? 1 : 0;
  const ring = 2 * Math.PI * 54;
  const atTable = order.diningMode === "dine-in";
  const steps: [Step, string][] = [
    ["new", "Sent"],
    ["cooking", "Confirmed"],
    ["ready", atTable ? "Served" : "Ready"],
  ];
  const reached = (x: Step) => ({ new: 0, cooking: 1, ready: 2, done: 3, cancelled: -1 })[s] >= ({ new: 0, cooking: 1, ready: 2 } as Record<string, number>)[x];

  return (
    <>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-bold tracking-widest text-muted uppercase">Order {shortId(order.id)}</p>
          <h1 className="text-2xl font-extrabold tracking-tight">{order.restaurantName}</h1>
          <p className="text-sm text-muted">{modeLabel(order)}</p>
        </div>
        <Link href="/orders" className="text-sm font-bold text-aura-dark">
          All orders
        </Link>
      </div>

      <section className={`rounded-3xl p-6 text-center ${s === "cancelled" ? "bg-deal-soft" : s === "ready" || s === "done" ? "bg-aura/10" : "bg-white ring-1 ring-line"}`}>
        {s === "cancelled" ? (
          <>
            <XCircle className="mx-auto h-14 w-14 text-deal" />
            <h2 className="mt-3 text-xl font-extrabold">Order cancelled</h2>
            <p className="mt-1 text-sm text-muted">{order.cancelledBy === "restaurant" ? `The kitchen couldn't take this order${order.cancellationReason ? `: ${order.cancellationReason}` : "."}` : "You cancelled this order."}</p>
          </>
        ) : s === "new" ? (
          <>
            <div className="relative mx-auto flex h-28 w-28 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-flash/15" />
              <span className="relative flex h-24 w-24 items-center justify-center rounded-full bg-flash/10">
                <ChefHat className="h-11 w-11 text-flash" />
              </span>
            </div>
            <h2 className="mt-3 text-xl font-extrabold">Waiting for the kitchen</h2>
            <p className="mt-1 text-sm text-muted">{order.manualPayment && order.paymentStatus !== "confirmed_manual" ? "Pay the kitchen with the reference below. When they confirm your order, they'll tell you how long it will take." : "The kitchen has your order. When they confirm it, they'll tell you how long it will take."}</p>
          </>
        ) : s === "cooking" ? (
          <>
            <div className="relative mx-auto h-40 w-40">
              <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
                <circle cx="60" cy="60" r="54" fill="none" stroke="#f3f4f6" strokeWidth="10" />
                <circle cx="60" cy="60" r="54" fill="none" stroke={left < 0 ? "#e11d2e" : "#ff6a00"} strokeWidth="10" strokeLinecap="round" strokeDasharray={ring} strokeDashoffset={ring * (1 - progress)} className="transition-[stroke-dashoffset] duration-1000" />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                {left > 0 ? (
                  <>
                    <span className="text-4xl font-extrabold tabular-nums">{clock(left)}</span>
                    <span className="text-xs font-semibold text-muted">minutes left</span>
                  </>
                ) : (
                  <span className="px-4 text-sm font-bold text-deal">Almost there</span>
                )}
              </div>
            </div>
            <h2 className="mt-3 text-xl font-extrabold">Your food is being prepared</h2>
            <p className="mt-1 text-sm text-muted">
              {left > 0 ? (
                <>
                  The kitchen expects it at <b className="text-ink">{timeOf(Number(order.kitchenReadyAt))}</b>
                  {order.waitSetBy === "kitchen" ? ` (about ${order.estimatedPreparationMinutes} minutes).` : "."}
                </>
              ) : (
                "It's taking a little longer than planned. It won't be long now."
              )}
            </p>
          </>
        ) : (
          <>
            <CheckCircle2 className="mx-auto h-14 w-14 text-aura" />
            <h2 className="mt-3 text-xl font-extrabold">{s === "done" ? (atTable ? "Enjoy your meal" : "Collected. Enjoy!") : atTable ? "Your food is ready" : "Ready to collect"}</h2>
            <p className="mt-1 text-sm text-muted">{s === "done" ? "Thank you for ordering." : atTable ? "It's on its way to your table." : `Collect it from ${order.restaurantName}.`}</p>
          </>
        )}

        {s !== "cancelled" && (
          <ol className="mt-6 flex items-center justify-between gap-2">
            {steps.map(([x, text], i) => (
              <li key={x} className="flex flex-1 items-center gap-2">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${reached(x) ? "bg-aura text-white" : "bg-gray-200 text-muted"}`}>{i + 1}</span>
                <span className={`text-xs font-bold ${reached(x) ? "text-ink" : "text-muted"}`}>{text}</span>
                {i < steps.length - 1 && <span className={`h-0.5 flex-1 rounded ${reached(steps[i + 1][0]) ? "bg-aura" : "bg-gray-200"}`} />}
              </li>
            ))}
          </ol>
        )}
      </section>

      {(s === "new" || s === "cooking") && user && (push === "off" || push === "needs-install") && (
        <div className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-line">
          <Bell className="h-5 w-5 shrink-0 text-flash" />
          <p className="flex-1 text-sm">{push === "off" ? "Get a notification when your food is ready, even with this page closed." : "On iPhone, add AuraEats to your Home Screen to get notifications."}</p>
          {push === "off" && (
            <Button tone="secondary" onClick={() => void enablePush(user.uid).then(() => toast("Notifications on")).catch((e) => toast(friendly(e)))}>
              Turn on
            </Button>
          )}
        </div>
      )}

      <section className="rounded-2xl bg-white p-4 ring-1 ring-line">
        <h2 className="mb-2 flex items-center gap-2 font-extrabold">
          <UtensilsCrossed className="h-4 w-4" /> Your order
        </h2>
        <ul className="divide-y divide-line">
          {(order.items || []).map((l: Row, i: number) => (
            <li key={l.cartItemId || i} className="flex gap-3 py-2.5">
              {l.menuItem?.image && <Photo src={l.menuItem.image} alt="" className="h-12 w-12 shrink-0 rounded-lg" />}
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-bold">
                  {l.quantity} × {l.menuItem?.name}
                </p>
                {[...(l.selectedAddons || []).map((a: Row) => a.name), l.selectedSpiceLevel && l.selectedSpiceLevel !== "No Pepper" ? l.selectedSpiceLevel : "", l.specialInstructions ? `“${l.specialInstructions}”` : ""].filter(Boolean).length > 0 && (
                  <p className="text-xs text-muted">{[...(l.selectedAddons || []).map((a: Row) => a.name), l.selectedSpiceLevel && l.selectedSpiceLevel !== "No Pepper" ? l.selectedSpiceLevel : "", l.specialInstructions ? `“${l.specialInstructions}”` : ""].filter(Boolean).join(" · ")}</p>
                )}
              </div>
              <span className="text-sm font-semibold">{money(l.itemTotal)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-2 space-y-1 border-t border-line pt-2 text-sm">
          {order.tax > 0 && (
            <p className="flex justify-between text-muted">
              <span>Tax</span>
              <span>{money(order.tax)}</span>
            </p>
          )}
          <p className="flex justify-between text-base font-extrabold">
            <span>Total</span>
            <span>{money(order.total)}</span>
          </p>
          <p className="flex items-center gap-1.5 text-muted">
            <Clock className="h-3.5 w-3.5" /> Ordered {when(order.createdAt)} · {payLabel[order.paymentMethod] || order.paymentMethod}
          </p>
        </div>
        {(order.scheduledFor || (order.diningMode === "delivery" && order.deliveryAddress)) && (
          <p className="mt-3 text-sm">
            {order.scheduledFor ? <>Pickup at <b>{new Date(Number(order.scheduledFor)).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}</b></> : null}
            {order.diningMode === "delivery" && order.deliveryAddress ? <>Delivering to <b>{order.deliveryAddress}</b></> : null}
          </p>
        )}
        {order.manualPayment && s !== "cancelled" && (
          order.paymentStatus === "confirmed_manual" ? (
            <p className="mt-3 flex items-center gap-2 rounded-xl bg-aura/10 p-3 text-sm font-semibold text-aura-deep">
              <CheckCircle2 className="h-5 w-5" /> {order.restaurantName} received your payment.
            </p>
          ) : (
            <div className="mt-3 space-y-2 rounded-xl bg-gold/15 p-4 text-sm ring-1 ring-gold/40">
              <p className="font-extrabold">Pay {money(order.total)} by {payLabel[order.manualPayment.network] || "mobile money"}</p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                <dt className="text-muted">To</dt>
                <dd className="font-semibold">{order.manualPayment.recipientName}</dd>
                <dt className="text-muted">Number</dt>
                <dd className="font-semibold tabular-nums">{order.manualPayment.number}</dd>
                <dt className="text-muted">Reference</dt>
                <dd className="flex items-center gap-2">
                  <b className="font-mono text-base">{order.paymentReference}</b>
                  <button type="button" className="text-xs font-bold text-aura-dark underline" onClick={() => void navigator.clipboard?.writeText(order.paymentReference).then(() => toast("Reference copied"))}>
                    Copy
                  </button>
                </dd>
              </dl>
              <p className="text-ink/75">
                Put the reference in the payment message. {order.diningMode === "dine-in" ? "Show the message to your server." : `${order.restaurantName} confirms your order once the money arrives.`}
              </p>
            </div>
          )
        )}
      </section>

      <Notice error={error} />
      {s === "new" && (
        <Button tone="danger" className="w-full" disabled={busy} onClick={cancel}>
          {busy ? "Cancelling…" : "Cancel order"}
        </Button>
      )}
    </>
  );
}
