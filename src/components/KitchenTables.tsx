import { useMemo, useState } from "react";
import { Copy, Download, ExternalLink, Plus, Printer, QrCode, Trash2 } from "lucide-react";
import { command, friendly } from "../lib/api";
import { enc, type Row } from "../lib/eats";
import { downloadPng, kitchenUrl, tableCard, tableUrl } from "../lib/qr";
import { Link } from "../lib/router";
import { Dialog } from "./Pickers";
import { Button, Field, Notice, inputClass } from "./forms";
import { toast } from "./Toast";
import { Empty } from "./ui";

// Tables for QR ordering. They are saved on the kitchen profile, the same
// list the Aura app's floor plan uses, so a table added in either place
// shows in both. The app's GPS table zones are kept as they are; tables
// added here sit on the kitchen's own pin with the smallest zone, so the
// phone never guesses between them and guests use the QR code instead.

type T = Row & { id: string; name: string; area: string; active: boolean };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "table";

export function TablesManager({ kitchen, canManage, onChanged }: { kitchen: Row; canManage: boolean; onChanged: () => void }) {
  const saved: T[] = kitchen.diningTables || [];
  const [tables, setTables] = useState<T[]>(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [showing, setShowing] = useState<T | null>(null);
  const dirty = JSON.stringify(tables) !== JSON.stringify(saved);
  const active = tables.filter((t) => t.active);
  const areas = useMemo(() => [...new Set(tables.map((t) => t.area).filter(Boolean))], [tables]);

  const save = async (next = tables) => {
    if (!kitchen.coords) return setError("Add your kitchen's location in Details first. Tables are placed at your kitchen.");
    setBusy(true);
    setError(null);
    try {
      await command(`/v1/business/${enc(kitchen.id)}/profile`, { diningTables: next, diningTablesVersion: kitchen.diningTablesVersion ?? 0 });
      toast("Tables saved");
      onChanged();
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  const addTables = (area: string, prefix: string, from: number, count: number, seats: number) => {
    const ids = new Set(tables.map((t) => t.id));
    const names = new Set(tables.map((t) => `${t.area.toLowerCase()}|${t.name.toLowerCase()}`));
    const made: T[] = [];
    for (let n = from; made.length < count && n < from + 200; n++) {
      const name = `${prefix} ${n}`.trim();
      if (names.has(`${area.toLowerCase()}|${name.toLowerCase()}`)) continue;
      let id = slug(`${area}-${name}`);
      while (ids.has(id)) id = `${id.slice(0, 70)}-${Math.random().toString(36).slice(2, 6)}`;
      ids.add(id);
      made.push({ id, name, area, active: true, seats, shape: "square", layoutX: 0.5, layoutY: 0.5, lat: kitchen.coords.lat, lng: kitchen.coords.lng, radiusMeters: 2 });
    }
    const next = [...tables, ...made].slice(0, 100);
    setTables(next);
    return next;
  };

  const download = (t: T | null) => void downloadPng(tableCard(kitchen.name, t, t ? tableUrl(kitchen.id, t.id) : kitchenUrl(kitchen.id)), `${slug(kitchen.name)}-${t ? slug(`${t.area}-${t.name}`) : "menu"}-qr.png`).catch((e) => toast(friendly(e)));

  return (
    <div className="space-y-4">
      <section className="flex flex-col gap-3 rounded-2xl bg-aura-deep p-5 text-white sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <QrCode className="mt-0.5 h-8 w-8 shrink-0 text-gold" />
          <div>
            <h3 className="text-lg font-extrabold">Put a QR code on every table</h3>
            <p className="text-sm text-white/80">Guests scan it with their phone camera, see your menu and order. You see which table each order is for.</p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {!tables.length ? (
            <Button className="bg-gold text-ink hover:bg-gold/90" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> Add your first tables
            </Button>
          ) : dirty || !active.length ? (
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2.5 text-sm font-semibold text-white/85">
              <Printer className="h-4 w-4" /> {dirty ? "Save your tables to print" : "Turn on a table to print"}
            </span>
          ) : (
            <Link href={`/kitchen/${enc(kitchen.id)}/qr`}>
              <Button className="bg-gold text-ink hover:bg-gold/90">
                <Printer className="h-4 w-4" /> Print all codes
              </Button>
            </Link>
          )}
        </div>
      </section>

      {!kitchen.published && (
        <p className="rounded-xl bg-gold/15 px-4 py-3 text-sm font-semibold text-amber-900">Your codes work once your kitchen is live. Finish Details and add a dish first.</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          {tables.length ? `${active.length} of ${tables.length} tables taking orders.` : "No tables yet. Add them to get a QR code for each one."}
        </p>
        <div className="flex gap-2">
          <Button tone="secondary" onClick={() => download(null)}>
            <Download className="h-4 w-4" /> Menu code (no table)
          </Button>
          {canManage && (
            <Button className="bg-flash hover:bg-flash-dark" onClick={() => setAdding(true)} disabled={tables.length >= 100}>
              <Plus className="h-4 w-4" /> Add tables
            </Button>
          )}
        </div>
      </div>

      {!tables.length ? (
        <Empty title="No tables yet" icon={<QrCode className="h-10 w-10 text-flash" strokeWidth={1.5} />}>
          Add your tables (for example Table 1 to Table 12), then print a code for each one.
        </Empty>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {tables.map((t, i) => (
            <div key={t.id} className={`flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ${t.active ? "ring-line" : "opacity-60 ring-line"}`}>
              <button type="button" onClick={() => setShowing(t)} disabled={!saved.some((s) => s.id === t.id)} aria-label={`Show the code for ${t.name}`} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gray-100 disabled:opacity-40">
                <QrCode className="h-6 w-6" />
              </button>
              <div className="min-w-0 flex-1">
                {canManage ? (
                  <input value={t.name} maxLength={60} aria-label="Table name" onChange={(e) => setTables(tables.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)))} className="w-full rounded-lg px-1 font-bold outline-none focus:ring-2 focus:ring-aura" />
                ) : (
                  <p className="font-bold">{t.name}</p>
                )}
                <p className="truncate px-1 text-xs text-muted">
                  {t.area || "No area"} · {t.seats ?? 4} seats{t.active ? "" : " · off"}
                </p>
              </div>
              {canManage && (
                <>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={t.active}
                    aria-label={`${t.name} taking orders`}
                    onClick={() => setTables(tables.map((x, n) => (n === i ? { ...x, active: !x.active } : x)))}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition ${t.active ? "bg-aura" : "bg-gray-300"}`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${t.active ? "left-5.5" : "left-0.5"}`} />
                  </button>
                  <button type="button" aria-label={`Remove ${t.name}`} onClick={() => setTables(tables.filter((_, n) => n !== i))} className="rounded-full p-1.5 text-muted hover:bg-gray-100 hover:text-deal">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      <Notice error={error} />
      {canManage && dirty && (
        <div className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 flex items-center justify-between gap-3 rounded-2xl bg-ink p-3 text-white shadow-xl md:bottom-4">
          <span className="text-sm font-semibold">You have unsaved table changes. A table you remove or switch off stops its code working.</span>
          <div className="flex shrink-0 gap-2">
            <Button tone="ghost" className="text-white hover:bg-white/10" onClick={() => setTables(saved)}>
              Undo
            </Button>
            <Button className="bg-flash hover:bg-flash-dark" disabled={busy} onClick={() => void save()}>
              {busy ? "Saving…" : "Save tables"}
            </Button>
          </div>
        </div>
      )}

      {adding && <AddTables areas={areas} onClose={() => setAdding(false)} onAdd={(a, p, f, c, s) => (setAdding(false), void save(addTables(a, p, f, c, s)))} />}
      {showing && <TableCode kitchen={kitchen} table={showing} onDownload={() => download(showing)} onClose={() => setShowing(null)} />}
    </div>
  );
}

function AddTables({ areas, onClose, onAdd }: { areas: string[]; onClose: () => void; onAdd: (area: string, prefix: string, from: number, count: number, seats: number) => void }) {
  const [area, setArea] = useState(areas[0] || "Main room");
  const [prefix, setPrefix] = useState("Table");
  const [from, setFrom] = useState(1);
  const [count, setCount] = useState(10);
  const [seats, setSeats] = useState(4);
  const num = (v: string, max: number) => Math.max(1, Math.min(max, Number(v.replace(/\D/g, "")) || 1));
  return (
    <Dialog
      title="Add tables"
      onClose={onClose}
      footer={
        <Button className="w-full bg-flash py-3 hover:bg-flash-dark" disabled={!prefix.trim()} onClick={() => onAdd(area.trim(), prefix.trim(), from, count, seats)}>
          Add {count} {count === 1 ? "table" : "tables"} and save
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Area" hint="Where they are, e.g. Main room, Garden, Upstairs.">
          <input list="table-areas" value={area} maxLength={60} onChange={(e) => setArea(e.target.value)} className={inputClass} />
          <datalist id="table-areas">
            {areas.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name">
            <input value={prefix} maxLength={40} onChange={(e) => setPrefix(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Seats each">
            <input inputMode="numeric" value={seats} onChange={(e) => setSeats(num(e.target.value, 24))} className={inputClass} />
          </Field>
          <Field label="Start at number">
            <input inputMode="numeric" value={from} onChange={(e) => setFrom(num(e.target.value, 999))} className={inputClass} />
          </Field>
          <Field label="How many">
            <input inputMode="numeric" value={count} onChange={(e) => setCount(num(e.target.value, 100))} className={inputClass} />
          </Field>
        </div>
        <p className="text-sm text-muted">
          Adds {prefix || "Table"} {from}
          {count > 1 ? ` to ${prefix || "Table"} ${from + count - 1}` : ""} in {area || "no area"}.
        </p>
      </div>
    </Dialog>
  );
}

function TableCode({ kitchen, table, onDownload, onClose }: { kitchen: Row; table: T; onDownload: () => void; onClose: () => void }) {
  const url = tableUrl(kitchen.id, table.id);
  const svg = tableCard(kitchen.name, table, url);
  return (
    <Dialog title={[table.area, table.name].filter(Boolean).join(" · ")} onClose={onClose}>
      <div className="space-y-4">
        <div className="mx-auto w-64 overflow-hidden rounded-2xl shadow ring-1 ring-line" dangerouslySetInnerHTML={{ __html: svg.replace("<svg ", '<svg style="width:100%;height:auto" ') }} />
        {!table.active && <p className="text-center text-sm font-semibold text-deal">This table is switched off, so the code won't take orders.</p>}
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={onDownload}>
            <Download className="h-4 w-4" /> Download
          </Button>
          <Button
            tone="secondary"
            onClick={async () => {
              await navigator.clipboard.writeText(url);
              toast("Link copied");
            }}
          >
            <Copy className="h-4 w-4" /> Copy link
          </Button>
        </div>
        <a href={url} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 text-sm font-bold text-aura-dark">
          <ExternalLink className="h-4 w-4" /> Try it as a guest
        </a>
        <Link href={`/kitchen/${enc(kitchen.id)}/qr?table=${enc(table.id)}`} className="flex items-center justify-center gap-1.5 text-sm font-bold text-ink">
          <Printer className="h-4 w-4" /> Print this code
        </Link>
      </div>
    </Dialog>
  );
}
