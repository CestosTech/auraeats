import { useState } from "react";
import { Bell, BellOff, BellRing, Smartphone } from "lucide-react";
import { friendly } from "../lib/api";
import { useUser } from "../lib/auth";
import { disablePush, enablePush, usePushState, type PushState } from "../lib/push";
import { Button } from "./forms";
import { toast } from "./Toast";

const help: Record<Exclude<PushState, "on" | "off">, string> = {
  "needs-install": "On iPhone, add AuraEats to your Home Screen first (Share, then Add to Home Screen), open it from there, then turn notifications on.",
  blocked: "Notifications are blocked for this site. Allow them in your browser's site settings, then come back.",
  unsupported: "This browser can't show notifications. Use Chrome, Edge or Firefox, or the Aura app.",
};

function usePushToggle(onText: string) {
  const user = useUser();
  const state = usePushState();
  const [busy, setBusy] = useState(false);
  const turnOn = async () => {
    if (!user) return;
    setBusy(true);
    try {
      await enablePush(user.uid);
      toast(onText);
    } catch (e) {
      toast(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  const turnOff = async () => {
    setBusy(true);
    await disablePush();
    setBusy(false);
    toast("Notifications off on this device");
  };
  return { user, state, busy, turnOn, turnOff };
}

/** On the kitchen's order board: new orders should reach staff even with the tab closed. */
export function KitchenAlerts() {
  const { user, state, busy, turnOn } = usePushToggle("Order alerts on. New orders will reach this device.");
  if (!user) return null;
  if (state === "on")
    return (
      <p className="flex items-center gap-2 text-sm font-semibold text-aura-dark">
        <BellRing className="h-4 w-4" /> Order alerts are on for this device.
      </p>
    );
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-gold/15 p-4 ring-1 ring-gold/40 sm:flex-row sm:items-center">
      <Bell className="h-6 w-6 shrink-0 text-amber-700" />
      <div className="flex-1">
        <p className="font-bold">Get new orders even when this page is closed</p>
        <p className="text-sm text-ink/75">{state === "off" ? "Turn on alerts on every phone or computer your staff use for orders." : help[state]}</p>
      </div>
      {state === "off" && (
        <Button className="bg-flash hover:bg-flash-dark" onClick={turnOn} disabled={busy}>
          <BellRing className="h-4 w-4" /> Turn on order alerts
        </Button>
      )}
    </div>
  );
}

/** A full on/off row, for the profile page. */
export function PushSetting() {
  const { user, state, busy, turnOn, turnOff } = usePushToggle("Notifications on");
  if (!user) return null;
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-white p-4 ring-1 ring-line sm:flex-row sm:items-center">
      {state === "on" ? <BellRing className="h-6 w-6 shrink-0 text-aura-dark" /> : state === "needs-install" ? <Smartphone className="h-6 w-6 shrink-0 text-muted" /> : <BellOff className="h-6 w-6 shrink-0 text-muted" />}
      <div className="flex-1">
        <p className="font-bold">Notifications on this device</p>
        <p className="text-sm text-muted">
          {state === "on" ? "On. You'll hear about your orders, and new orders if you run a kitchen." : state === "off" ? "Off. Turn on to hear when your food is confirmed and ready." : help[state]}
        </p>
      </div>
      {state === "on" ? (
        <Button tone="secondary" onClick={turnOff} disabled={busy}>
          Turn off
        </Button>
      ) : state === "off" ? (
        <Button onClick={turnOn} disabled={busy}>
          Turn on
        </Button>
      ) : null}
    </section>
  );
}
