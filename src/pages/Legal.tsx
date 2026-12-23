import { Link } from "../lib/router";
import { useSeo } from "../lib/seo";
import content from "../lib/legal-content.json";

// The same Terms and Privacy text as the main Aura website (copied from
// auraweb/src/platform/legal-content.json; keep the two in step).
type Section = { id: string; title: string; paragraphs: string[]; links?: { label: string; url: string }[] };

export function LegalPage({ privacy = false }: { privacy?: boolean }) {
  const page = privacy ? content.privacy : content.terms;
  const sections = page.sections as Section[];
  useSeo({ title: page.title, path: privacy ? "/privacy" : "/terms", description: page.intro });
  return (
    <article className="mx-auto max-w-3xl space-y-5 rounded-2xl bg-white p-5 leading-relaxed ring-1 ring-line sm:p-8">
      <header className="space-y-2">
        <p className="text-xs font-bold tracking-wider text-flash-dark uppercase">Aura Liberia · Your information and your choices</p>
        <h1 className="text-2xl font-extrabold sm:text-3xl">{page.title}</h1>
        <p className="text-sm text-muted">Updated {content.updated}</p>
        <p>{page.intro}</p>
      </header>
      <nav aria-label="Legal documents" className="flex flex-wrap gap-2">
        <Link href="/terms" className={`rounded-full px-4 py-2 text-sm font-bold ring-1 ${privacy ? "ring-line" : "bg-ink text-white ring-ink"}`}>
          Terms & Conditions
        </Link>
        <Link href="/privacy" className={`rounded-full px-4 py-2 text-sm font-bold ring-1 ${privacy ? "bg-ink text-white ring-ink" : "ring-line"}`}>
          Privacy Policy
        </Link>
      </nav>
      <nav aria-label="On this page" className="rounded-xl bg-page p-4">
        <h2 className="font-bold">On this page</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
          {sections.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="underline-offset-2 hover:underline">
                {s.title.replace(/^\d+\. /, "")}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      {sections.map((s) => (
        <section key={s.id} id={s.id} className="scroll-mt-40 space-y-2">
          <h2 className="text-lg font-extrabold">{s.title}</h2>
          {s.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          {s.links?.map((l) => (
            <p key={l.url}>
              <a href={l.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-aura-dark underline">
                {l.label} ↗
              </a>
            </p>
          ))}
        </section>
      ))}
      <aside className="rounded-xl bg-page p-4">
        <h2 className="font-bold">Operator and contact</h2>
        <p>{content.operator}</p>
        {content.contactEmail ? (
          <a href={`mailto:${content.contactEmail}`} className="font-semibold text-aura-dark underline">
            {content.contactEmail}
          </a>
        ) : (
          <p className="text-sm text-muted">Contact details are being confirmed.</p>
        )}
      </aside>
    </article>
  );
}
