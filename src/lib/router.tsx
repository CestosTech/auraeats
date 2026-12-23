import { useState, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from "react";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
// How the current page was reached, so page motion can match (lib/motion.ts).
let move: "forward" | "back" = "forward";
export const lastMove = () => move;

// ---- Going back to the exact place ----
// Each step in this visit has a number (kept in history.state) and remembers
// how far down the page was and which tabs were open. The browser's own
// scroll memory runs before the app has drawn the page, so it is turned off.

type Entry = { y: number; kept: Record<string, unknown> };
const KEY = "aura_nav";
const here = () => Number(history.state?.aura ?? 0);
let entries: Record<number, Entry> = {};
const entry = (i = here()) => (entries[i] ??= { y: 0, kept: {} });

if (typeof history.state?.aura === "number") {
  try {
    entries = JSON.parse(sessionStorage.getItem(KEY) || "{}");
  } catch {
    /* private mode */
  }
} else history.replaceState({ ...history.state, aura: 0 }, "");
history.scrollRestoration = "manual";

let restoring: ReturnType<typeof setInterval> | undefined;
const stopRestoring = () => {
  clearInterval(restoring);
  restoring = undefined;
};
/** Scrolls to where the page was, waiting for its content if it is still loading. */
function restore() {
  stopRestoring();
  const { y } = entry();
  const until = Date.now() + 4000;
  const step = () => {
    window.scrollTo({ top: y });
    if (Math.abs(window.scrollY - y) < 2 || Date.now() > until) stopRestoring();
  };
  restoring = setInterval(step, 60);
  step();
}
// Never fight someone who has started scrolling themselves.
for (const type of ["wheel", "touchstart", "keydown"]) window.addEventListener(type, stopRestoring, { passive: true });
window.addEventListener("scroll", () => void (restoring === undefined && (entry().y = window.scrollY)), { passive: true });
window.addEventListener("pagehide", () => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(entries));
  } catch {
    /* private mode */
  }
});
if (entry().y) setTimeout(restore);

window.addEventListener("popstate", () => {
  move = "back";
  // Holds off the scroll memory while the old page is being swapped out.
  stopRestoring();
  restoring = setInterval(() => {}, 1000);
  notify();
  restore();
});

/** Like useState, but the value is still there when someone comes back to this page. */
export function useKept<T>(key: string, initial: T) {
  const [at] = useState(here);
  const [value, set] = useState<T>(() => (key in entry(at).kept ? (entry(at).kept[key] as T) : initial));
  return [value, (next: T) => ((entry(at).kept[key] = next), set(next))] as const;
}

/** Back to wherever this page was opened from; `fallback` when it was opened directly. */
export function goBack(fallback: string) {
  if (here() > 0) history.back();
  else {
    navigate(fallback, { replace: true });
    move = "back";
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => location.pathname + location.search;

export function navigate(to: string, { replace = false } = {}) {
  if (to === snapshot()) return;
  move = "forward";
  stopRestoring();
  const at = replace ? here() : here() + 1;
  if (replace) history.replaceState({ aura: at }, "", to);
  else {
    entry().y = window.scrollY;
    history.pushState({ aura: at }, "", to);
  }
  for (const i of Object.keys(entries)) if (Number(i) >= at) delete entries[Number(i)];
  window.scrollTo({ top: 0 });
  notify();
}

export function useLocation() {
  const path = useSyncExternalStore(subscribe, snapshot);
  const url = new URL(path, location.origin);
  return { pathname: url.pathname, params: url.searchParams, href: path };
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  /** Swap this page for the current one instead of adding a step to go back through. */
  replace?: () => boolean;
};
export function Link({ href = "/", onClick, replace, ...rest }: LinkProps) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (/^https?:/.test(href) && !href.startsWith(location.origin)) return;
    if (/^(tel|mailto):/.test(href)) return;
    e.preventDefault();
    navigate(href, { replace: replace?.() });
  };
  return <a href={href} onClick={handle} {...rest} />;
}
