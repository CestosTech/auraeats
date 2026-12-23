import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { lastMove, useLocation } from "./router";

// Motion for the whole site. Entrances are CSS classes (fx-* in index.css);
// this file adds what CSS can't do alone: exits, page changes and folding.
// Everything is skipped for people who ask their device for less motion.

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Plays the closing animation of something React removes at once. A lifeless
 * copy takes its place for a moment, so callers can keep writing
 * {open && <Dialog/>} and nothing waits on the animation.
 */
export function useExit(ref: RefObject<HTMLElement | null>, ms = 220) {
  useLayoutEffect(() => {
    const node = ref.current;
    return () => {
      const parent = node?.parentNode;
      if (!node || !parent || calm()) return;
      const ghost = node.cloneNode(true) as HTMLElement;
      const from = node.querySelectorAll<HTMLElement>("*");
      const scrolled = [...from].map((el) => el.scrollTop);
      const typed = [...from].map((el) => (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : null));
      queueMicrotask(() => {
        // Still there: React only re-ran the effect.
        if (node.isConnected || !parent.isConnected) return;
        ghost.removeAttribute("id");
        ghost.setAttribute("aria-hidden", "true");
        ghost.inert = true;
        ghost.dataset.closing = "";
        const to = ghost.querySelectorAll<HTMLElement>("*");
        to.forEach((el, i) => {
          el.removeAttribute("id");
          const value = typed[i];
          if (value !== null && (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type !== "file"))) el.value = value;
        });
        parent.appendChild(ghost);
        to.forEach((el, i) => scrolled[i] && (el.scrollTop = scrolled[i]));
        setTimeout(() => ghost.remove(), ms);
      });
    };
  }, [ref, ms]);
}

/**
 * Eases each new page in: forward moves slide up slightly, going back only
 * fades (iPhones already slide the page when you swipe back). The page is
 * animated in place, never remounted, so its state is untouched.
 */
export function usePageMotion() {
  const ref = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const previous = useRef(pathname);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = pathname;
    if (before === pathname || calm()) return;
    // Switching chats beside the list is not a new page.
    if (before.startsWith("/messages") && pathname.startsWith("/messages") && innerWidth >= 768) return;
    const back = lastMove() === "back";
    ref.current?.animate(
      back
        ? [{ opacity: 0.4 }, { opacity: 1 }]
        : [
            { opacity: 0, transform: "translateY(14px)" },
            { opacity: 1, transform: "none" },
          ],
      {
        duration: back ? 180 : 360,
        easing: EASE,
      },
    );
  }, [pathname]);
  return ref;
}

/** Keeps folding content on the page until it has finished closing. */
export function useFold(open: boolean, ms = 300) {
  const [mounted, setMounted] = useState(open);
  const [expanded, setExpanded] = useState(open);
  useEffect(() => {
    if (open) {
      setMounted(true);
      // Next frame, so the browser sees the closed height first.
      const t = setTimeout(() => setExpanded(true), 20);
      return () => clearTimeout(t);
    }
    setExpanded(false);
    const t = setTimeout(() => setMounted(false), calm() ? 0 : ms);
    return () => clearTimeout(t);
  }, [open, ms]);
  return { mounted: mounted || open, expanded };
}
