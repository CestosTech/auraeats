import { photo } from "../lib/photo";
import {
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { ImageIcon, LoaderCircle } from "lucide-react";

export const inputClass =
  "w-full rounded-xl bg-white px-3.5 py-2.5 text-sm ring-1 ring-line outline-none transition placeholder:text-muted/70 focus:ring-2 focus:ring-aura disabled:bg-gray-50";

export function Field({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block space-y-1.5 ${className}`}>
      <span className="block text-sm font-semibold">{label}</span>
      {children}
      {hint && <small className="block text-xs text-muted">{hint}</small>}
    </label>
  );
}

type Tone = "primary" | "secondary" | "danger" | "ghost";
const tones: Record<Tone, string> = {
  primary: "bg-aura text-white hover:bg-aura-dark",
  secondary: "bg-white text-ink ring-1 ring-line hover:ring-ink",
  danger: "bg-white text-deal ring-1 ring-deal/40 hover:bg-deal-soft",
  ghost: "text-ink hover:bg-gray-100",
};

export function Button({
  tone = "primary",
  className = "",
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold [&>svg]:shrink-0 transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 ${tones[tone]} ${className}`}
      {...rest}
    />
  );
}

export function Notice({
  error,
  retry,
}: {
  error?: string | null;
  retry?: () => void;
}) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 rounded-xl bg-deal-soft px-4 py-3 text-sm font-semibold text-deal"
    >
      <span>{error}</span>
      {retry && (
        <button type="button" onClick={retry} className="shrink-0 underline">
          Try again
        </button>
      )}
    </div>
  );
}

export function Busy({ text = "Loading…" }: { text?: string }) {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 py-8 text-sm text-muted"
    >
      <LoaderCircle className="h-5 w-5 animate-spin" /> {text}
    </div>
  );
}

export function Photo({
  src,
  alt = "",
  className = "",
}: {
  src?: string;
  alt?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [original, setOriginal] = useState(false);
  useEffect(() => {
    setFailed(false);
    setOriginal(false);
  }, [src]);
  return src && !failed ? (
    <img
      {...(original ? { src } : photo(src, "card"))}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => (original || photo(src, "card").src === src ? setFailed(true) : setOriginal(true))}
      className={`object-cover ${className}`}
    />
  ) : (
    <span
      role="img"
      aria-label={alt || "No photo"}
      className={`flex items-center justify-center bg-gray-100 text-gray-400 ${className}`}
    >
      <ImageIcon className="h-1/3 w-1/3 min-h-4 min-w-4" />
    </span>
  );
}

/** An on/off switch instead of a browser checkbox. */
export function Switch({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-2xl bg-white px-4 py-3 text-left ring-1 ring-line disabled:opacity-50"
    >
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? "bg-aura" : "bg-gray-300"}`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-5.5" : "left-0.5"}`}
        />
      </span>
    </button>
  );
}

export function Chips<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: [T, ReactNode][];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    // The outer box takes the parent's spacing; the inner row's 4px padding
    // (offset by a negative margin) keeps chip outlines from being clipped.
    <div className="min-w-0">
      <div
        role="group"
        aria-label={label}
        className="scroll-row -m-1 flex gap-2 overflow-x-auto p-1"
      >
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition ${value === v ? "bg-ink text-white ring-ink" : "bg-white ring-line hover:ring-ink"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

const statusTones: Record<string, string> = {
  requested: "bg-gold/20 text-amber-800",
  pending: "bg-gold/20 text-amber-800",
  confirmed: "bg-sky-100 text-sky-800",
  sent: "bg-violet-100 text-violet-800",
  completed: "bg-aura/15 text-aura-deep",
  active: "bg-aura/15 text-aura-deep",
  approved: "bg-aura/15 text-aura-deep",
  published: "bg-aura/15 text-aura-deep",
  declined: "bg-deal-soft text-deal",
  cancelled: "bg-gray-100 text-muted",
  rejected: "bg-deal-soft text-deal",
  suspended: "bg-deal-soft text-deal",
  draft: "bg-gray-100 text-muted",
};
export function Status({
  status,
  children,
}: {
  status: string;
  children?: ReactNode;
}) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${statusTones[status] || "bg-gray-100 text-muted"}`}
    >
      {children ?? status}
    </span>
  );
}

export const label = (value: unknown) =>
  String(value || "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
