import { ArrowLeft, Printer } from "lucide-react";
import { useRemote } from "../lib/api";
import { enc, type Row } from "../lib/eats";
import { tableCard, tableUrl } from "../lib/qr";
import { Link, useLocation } from "../lib/router";
import { useSeo } from "../lib/seo";
import { Busy, Button } from "../components/forms";
import { Empty, SignInGate } from "../components/ui";

// Every active table's card, laid out to print on A4 or Letter paper: four
// cards to a page, each 4 × 6 inches once cut out.
export function PrintQrPage({ id }: { id: string }) {
  useSeo({ title: "Table QR codes", noindex: true });
  return (
    <SignInGate reason="Sign in with your kitchen account to print its table codes.">
      <Cards id={id} />
    </SignInGate>
  );
}

function Cards({ id }: { id: string }) {
  const { params } = useLocation();
  const only = params.get("table");
  const dash = useRemote<Row>(`/v1/business/${enc(id)}`);
  if (dash.loading && !dash.data) return <Busy />;
  const k = dash.data?.restaurant;
  if (!k) return <Empty title="Couldn't open this kitchen">{dash.error}</Empty>;
  const tables: Row[] = (k.diningTables || []).filter((t: Row) => t.active && (!only || t.id === only));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/kitchen/${enc(id)}?tab=tables`} className="inline-flex items-center gap-1.5 text-sm font-bold">
          <ArrowLeft className="h-4 w-4" /> Back to tables
        </Link>
        <div className="flex items-center gap-3">
          <p className="text-sm text-muted">
            {tables.length} {tables.length === 1 ? "card" : "cards"}. Print, cut out and place one on each table.
          </p>
          <Button className="bg-flash hover:bg-flash-dark" disabled={!tables.length} onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print
          </Button>
        </div>
      </div>
      {!tables.length ? (
        <Empty title="No active tables">Add tables and switch them on first.</Empty>
      ) : (
        <div className="grid grid-cols-1 justify-items-center gap-4 sm:grid-cols-2 print:grid-cols-2 print:gap-[0.3in]">
          {tables.map((t) => (
            <div
              key={t.id}
              className="w-full max-w-[4in] break-inside-avoid overflow-hidden rounded-2xl shadow ring-1 ring-line print:rounded-none print:shadow-none print:ring-1 print:ring-gray-300"
              dangerouslySetInnerHTML={{ __html: tableCard(k.name, { id: t.id, name: t.name, area: t.area }, tableUrl(id, t.id)).replace("<svg ", '<svg style="display:block;width:100%;height:auto" ') }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
