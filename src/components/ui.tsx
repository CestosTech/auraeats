import { useEffect, useState, type ReactNode } from "react";
import { ChefHat, Clock, MapPin, UtensilsCrossed } from "lucide-react";
import { authConfigured, requireLogin, useAuthState } from "../lib/auth";
import { Link } from "../lib/router";
import { type Kitchen } from "../lib/eats";
import { Busy, Button, Photo } from "./forms";

/** Three moving dots in place of a number that is still loading. */
export function Dots() {
  return (
    <span role="status" aria-label="Loading" className="inline-flex h-[1em] items-center gap-[0.16em] align-middle">
      {[0, 1, 2].map((i) => (
        <span key={i} className="fx-dot h-[0.2em] w-[0.2em] rounded-full bg-current" style={{ animationDelay: `${i * 0.15}s` }} />
      ))}
    </span>
  );
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function Section({ title, action, children, className = "" }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl bg-white p-4 ring-1 ring-line ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold tracking-tight">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-line">
      {icon ?? <UtensilsCrossed className="h-10 w-10 text-aura" strokeWidth={1.5} />}
      <h2 className="text-lg font-bold">{title}</h2>
      <div className="max-w-md text-sm text-muted">{children}</div>
    </div>
  );
}

/** Shows children once signed in. Guests (who ordered without signing in) pass only where `guests` is set. */
export function SignInGate({ reason, children, guests = false }: { reason: string; children: ReactNode; guests?: boolean }) {
  const { user, ready } = useAuthState();
  if (!authConfigured) return <Empty title="Sign-in is not set up">This build has no sign-in settings.</Empty>;
  if (!ready) return <Busy />;
  if (!user || (user.isAnonymous && !guests))
    return (
      <Empty title={user ? "Sign in with Google to continue" : "Sign in to continue"}>
        <p>{reason}</p>
        <Button className="mt-4" onClick={() => void requireLogin()}>
          Sign in
        </Button>
      </Empty>
    );
  return <>{children}</>;
}

/** "Open" / "Closed" from the kitchen's own switch and hours (the server has the final say). */
export function openState(k: Kitchen, now = Date.now()) {
  if (k.isOpen === false) return { open: false, text: "Closed" };
  if (Number(k.pausedUntil) > now) return { open: false, text: "Not taking orders right now" };
  if (k.openingTime && k.closingTime) {
    const d = new Date(now);
    const t = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const inside = k.openingTime <= k.closingTime ? t >= k.openingTime && t < k.closingTime : t >= k.openingTime || t < k.closingTime;
    return inside ? { open: true, text: `Open until ${k.closingTime}` } : { open: false, text: `Opens at ${k.openingTime}` };
  }
  return { open: true, text: "Open now" };
}

export function KitchenCard({ kitchen: k }: { kitchen: Kitchen }) {
  const state = openState(k);
  return (
    <Link href={`/k/${encodeURIComponent(k.id)}`} className="group flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-line transition hover:-translate-y-0.5 hover:shadow-lg active:scale-[0.98]">
      <div className="relative aspect-[16/9] overflow-hidden bg-gradient-to-br from-orange-100 to-amber-50">
        {k.heroImage ? (
          <Photo src={k.heroImage} alt={k.name} className="h-full w-full transition duration-300 group-hover:scale-105" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-flash">
            <ChefHat className="h-12 w-12" strokeWidth={1.4} />
          </span>
        )}
        {!state.open && <span className="absolute inset-0 flex items-center justify-center bg-ink/55 text-sm font-bold text-white">{state.text}</span>}
        {k.logoImage && (
          <span className="absolute bottom-2 left-2 h-11 w-11 overflow-hidden rounded-full bg-white ring-2 ring-white">
            <Photo src={k.logoImage} alt="" className="h-full w-full" />
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <h3 className="truncate font-extrabold">{k.name}</h3>
        <p className="truncate text-sm text-muted">{k.tagline || k.cuisine || "Kitchen"}</p>
        <p className="mt-auto flex items-center gap-3 pt-1 text-xs text-muted">
          <span className={`inline-flex items-center gap-1 font-semibold ${state.open ? "text-aura-dark" : ""}`}>
            <Clock className="h-3.5 w-3.5" /> {state.text}
          </span>
          {k.neighborhood && (
            <span className="inline-flex min-w-0 items-center gap-1 truncate">
              <MapPin className="h-3.5 w-3.5 shrink-0" /> {String(k.neighborhood).split(",")[0]}
            </span>
          )}
        </p>
      </div>
    </Link>
  );
}

export function SkeletonCards({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-2xl bg-white ring-1 ring-line">
          <div className="aspect-[16/9] animate-pulse bg-gray-100" />
          <div className="space-y-2 p-3">
            <div className="h-4 w-2/3 animate-pulse rounded bg-gray-100" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-gray-100" />
          </div>
        </div>
      ))}
    </div>
  );
}
