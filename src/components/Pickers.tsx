import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type React from "react";
import { useExit } from "../lib/motion";
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Search, X } from "lucide-react";

// Custom dropdowns and date/time pickers, matching the main Aura website:
// a button shows the current choice and opens a panel (a bottom sheet on
// phones) with a search box and ticked options. No native <select> or
// date inputs, so they look the same on every browser and phone.

let openDialogs = 0;
let savedOverflow = "";

// footer: actions kept in view below the scrolling content (e.g. Save).
export function Dialog({ title, onClose, children, footer, action, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; action?: ReactNode; wide?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const titleId = useId();
  const root = useRef<HTMLDivElement>(null);
  useExit(root, 240);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!openDialogs++) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
      }
      if (e.key === "Tab" && panel.current) {
        const nodes = [...panel.current.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),a[href],[tabindex='0']")];
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    panel.current?.addEventListener("keydown", onKey);
    const node = panel.current;
    return () => {
      node?.removeEventListener("keydown", onKey);
      if (!--openDialogs) document.body.style.overflow = savedOverflow;
      before?.focus?.();
    };
  }, []);

  // Drawn at the top of the page: a parent with a blur or transform (like
  // the sticky header) would otherwise pin this "fixed" sheet to itself.
  return createPortal(
    <div ref={root} className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
      <button type="button" aria-label="Close" tabIndex={-1} className="fx-backdrop absolute inset-0 bg-black/40" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`fx-sheet relative flex w-full flex-col rounded-t-3xl bg-white shadow-2xl outline-none sm:rounded-3xl ${wide ? "max-h-[92dvh] sm:max-w-xl" : "max-h-[85dvh] sm:max-w-md"}`}
      >
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <h2 id={titleId} className="min-w-0 flex-1 text-lg font-extrabold">
            {title}
          </h2>
          {action}
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200">
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className={`min-h-0 flex-1 overflow-y-auto px-4 pt-4 sm:px-5 ${footer ? "pb-4" : "pb-[calc(1.5rem+env(safe-area-inset-bottom))]"}`}>{children}</div>
        {footer && <div className="space-y-2 border-t border-line px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export type Option = string | { value: string; label: string };
const normalise = (options: Option[]) => options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));

export function Dropdown({
  label,
  value,
  options,
  onChange,
  placeholder = "Choose an option",
  showLabel = false,
  className = "",
  buttonClassName = "",
  searchable,
  disabled = false,
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  placeholder?: string;
  showLabel?: boolean;
  className?: string;
  buttonClassName?: string;
  searchable?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const list = normalise(options);
  const current = list.find((o) => o.value === value);
  const canSearch = searchable ?? list.length > 8;
  const shown = useMemo(() => list.filter((o) => o.label.toLowerCase().includes(query.toLowerCase())), [list, query]);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const trigger = useRef<HTMLButtonElement>(null);
  // Desktop: a menu right under the button. Phones: a bottom sheet.
  const [desktop, setDesktop] = useState(() => matchMedia("(min-width: 640px)").matches);
  useEffect(() => {
    const mq = matchMedia("(min-width: 640px)");
    const update = () => setDesktop(mq.matches);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  // Arrow keys move between options; the chosen one has focus on open.
  useEffect(() => {
    if (!open) return;
    const start = Math.max(0, shown.findIndex((o) => o.value === value));
    if (!canSearch) requestAnimationFrame(() => optionRefs.current[start]?.focus());
  }, [open]);
  const move = (index: number, step: number) => {
    const next = (index + step + shown.length) % shown.length;
    optionRefs.current[next]?.focus();
  };

  return (
    <>
      <span className={`inline-flex items-center gap-2 ${className}`}>
        {showLabel && <span className="text-sm text-muted">{label}</span>}
        <button
          ref={trigger}
          type="button"
          disabled={disabled}
          aria-haspopup={desktop ? "listbox" : "dialog"}
          aria-expanded={open}
          aria-label={showLabel ? undefined : `${label}: ${current?.label || placeholder}`}
          onClick={() => {
            setQuery("");
            setOpen((o) => !o);
          }}
          className={`inline-flex items-center justify-between gap-2 rounded-full bg-white px-3.5 py-1.5 text-sm font-semibold ring-1 ring-line transition hover:ring-ink disabled:opacity-50 ${buttonClassName}`}
        >
          <span className="truncate">{current?.label || placeholder}</span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </button>
      </span>
      {open &&
        (desktop ? (
          <Popover anchor={trigger} onClose={close} label={label}>

          {canSearch && (
            <label className="mb-3 flex items-center gap-2 rounded-full bg-gray-100 px-4 py-2.5 ring-aura focus-within:ring-2">
              <Search className="h-4 w-4 text-muted" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    optionRefs.current[0]?.focus();
                  }
                }}
                placeholder="Find an option…"
                aria-label={`Search ${label}`}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </label>
          )}
          <div role="listbox" aria-label={label} className="space-y-1">
            {shown.map((o, i) => {
              const selected = o.value === value;
              return (
                <button
                  key={o.value}
                  ref={(el) => {
                    optionRefs.current[i] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      move(i, 1);
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      move(i, -1);
                    }
                  }}
                  onClick={() => {
                    onChange(o.value);
                    close();
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3 ${desktop ? "py-2" : "py-3"} text-left text-sm font-semibold transition ${selected ? "bg-aura/10 text-aura-deep" : "hover:bg-gray-50"}`}
                >
                  {o.label}
                  {selected && <Check className="h-5 w-5 text-aura-dark" />}
                </button>
              );
            })}
            {!shown.length && <p className="py-6 text-center text-sm text-muted">No options match.</p>}
          </div>
          </Popover>
        ) : (
          <Dialog title={label} onClose={close}>

          {canSearch && (
            <label className="mb-3 flex items-center gap-2 rounded-full bg-gray-100 px-4 py-2.5 ring-aura focus-within:ring-2">
              <Search className="h-4 w-4 text-muted" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    optionRefs.current[0]?.focus();
                  }
                }}
                placeholder="Find an option…"
                aria-label={`Search ${label}`}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </label>
          )}
          <div role="listbox" aria-label={label} className="space-y-1">
            {shown.map((o, i) => {
              const selected = o.value === value;
              return (
                <button
                  key={o.value}
                  ref={(el) => {
                    optionRefs.current[i] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      move(i, 1);
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      move(i, -1);
                    }
                  }}
                  onClick={() => {
                    onChange(o.value);
                    close();
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3 ${desktop ? "py-2" : "py-3"} text-left text-sm font-semibold transition ${selected ? "bg-aura/10 text-aura-deep" : "hover:bg-gray-50"}`}
                >
                  {o.label}
                  {selected && <Check className="h-5 w-5 text-aura-dark" />}
                </button>
              );
            })}
            {!shown.length && <p className="py-6 text-center text-sm text-muted">No options match.</p>}
          </div>
          </Dialog>
        ))}
    </>
  );
}

// A floating menu fixed under (or above, if there is no room) its button.
function Popover({
  anchor,
  onClose,
  label,
  children,
}: {
  anchor: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  label: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<React.CSSProperties>({ visibility: "hidden" });
  useExit(panel, 140);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.max(r.width, 220);
      const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const up = below < 240 && above > below;
      const maxHeight = Math.min(360, up ? above : below);
      setStyle(up ? { left, width, bottom: window.innerHeight - r.top + 6, maxHeight } : { left, width, top: r.bottom + 6, maxHeight });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor]);

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !anchor.current?.contains(t)) closeRef.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
      }
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [anchor]);

  return createPortal(
    <div
      ref={panel}
      aria-label={label}
      style={style}
      className={`fx-menu ${"bottom" in style ? "origin-bottom-left" : "origin-top-left"} fixed z-[70] overflow-y-auto rounded-2xl bg-white p-1.5 shadow-xl ring-1 ring-line`}
    >
      {children}
    </div>,
    document.body,
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

export function DateTimeField({
  label,
  value,
  onChange,
  min,
  withTime = true,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  withTime?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => new Date(value));
  const [date, setDate] = useState(() => new Date(value));
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const minDay = min ? new Date(new Date(min).setHours(0, 0, 0, 0)).getTime() : -Infinity;
  const tooEarly = min !== undefined && date.getTime() < min;

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setDate(new Date(value));
          setMonth(new Date(value));
          setOpen(true);
        }}
        className="flex w-full items-center justify-between gap-2 rounded-2xl bg-white px-4 py-3 text-left text-sm font-semibold ring-1 ring-line hover:ring-ink"
      >
        <span>
          <span className="block text-xs font-medium text-muted">{label}</span>
          {new Date(value).toLocaleString(undefined, withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" })}
        </span>
        <CalendarDays className="h-5 w-5 text-muted" />
      </button>
      {open && (
        <Dialog title={label} onClose={() => setOpen(false)}>
          <div className="flex items-center justify-between">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
              className="flex h-9 w-9 items-center justify-center rounded-full ring-1 ring-line hover:ring-ink"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <strong>{month.toLocaleString(undefined, { month: "long", year: "numeric" })}</strong>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
              className="flex h-9 w-9 items-center justify-center rounded-full ring-1 ring-line hover:ring-ink"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
          <div className="my-4 grid grid-cols-7 gap-1.5 text-center">
            {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
              <span key={d} className="text-xs font-semibold text-muted">
                {d}
              </span>
            ))}
            {Array.from({ length: first.getDay() }, (_, i) => (
              <span key={`blank-${i}`} />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const day = new Date(month.getFullYear(), month.getMonth(), i + 1);
              const chosen = date.getFullYear() === day.getFullYear() && date.getMonth() === day.getMonth() && date.getDate() === i + 1;
              const blocked = day.getTime() < minDay;
              return (
                <button
                  key={i}
                  type="button"
                  disabled={blocked}
                  aria-pressed={chosen}
                  aria-label={day.toLocaleDateString(undefined, { dateStyle: "full" })}
                  onClick={() => setDate(new Date(day.getFullYear(), day.getMonth(), day.getDate(), date.getHours(), date.getMinutes()))}
                  className={`rounded-xl py-2.5 text-sm font-semibold transition disabled:opacity-30 ${chosen ? "bg-ink text-white" : "bg-gray-100 hover:bg-aura/15"}`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          {withTime && (
            <div className="grid grid-cols-2 gap-3">
              <Dropdown
                label="Hour"
                showLabel
                value={String(date.getHours())}
                options={Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: pad(h) }))}
                onChange={(v) => setDate(new Date(new Date(date).setHours(Number(v))))}
                searchable={false}
                buttonClassName="w-20"
              />
              <Dropdown
                label="Minute"
                showLabel
                value={String(date.getMinutes())}
                options={Array.from({ length: 12 }, (_, m) => ({ value: String(m * 5), label: pad(m * 5) })).concat(
                  date.getMinutes() % 5 ? [{ value: String(date.getMinutes()), label: pad(date.getMinutes()) }] : [],
                )}
                onChange={(v) => setDate(new Date(new Date(date).setMinutes(Number(v))))}
                searchable={false}
                buttonClassName="w-20"
              />
            </div>
          )}
          <p className="mt-3 text-[11px] text-muted">Time zone: {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
          {tooEarly && <p className="mt-1 text-sm font-semibold text-deal">Choose a later time.</p>}
          <button
            type="button"
            disabled={tooEarly}
            onClick={() => {
              onChange(date.getTime());
              setOpen(false);
            }}
            className="mt-4 w-full rounded-full bg-aura py-3 font-extrabold text-white hover:bg-aura-dark disabled:opacity-50"
          >
            {withTime ? "Use this date & time" : "Use this date"}
          </button>
        </Dialog>
      )}
    </>
  );
}
