import { useEffect } from "react";
export const SITE_URL = "https://eats.auralr.com";
export const SITE_NAME = "AuraEats";
export const DEFAULT_TITLE = "AuraEats · Order from kitchens across Liberia";
export const DEFAULT_DESCRIPTION =
  "Order from Liberian kitchens on AuraEats. Scan the QR code on your table, see the menu, order, and watch the kitchen confirm it with a wait time.";
export const DEFAULT_IMAGE = `${SITE_URL}/og-image.png`;
const clip = (text: string, max: number) => (text.length <= max ? text : text.slice(0, max - 1).trimEnd() + "…");

// Page-level search and share tags. The defaults match index.html, which is
// what crawlers that don't run JavaScript see; product pages also get their
// tags are set here when a page opens.


export type Seo = {
  title?: string;
  description?: string;
  path?: string;
  image?: string;
  type?: "website";
  noindex?: boolean;
  jsonLd?: object | object[] | null;
};

function setMeta(attr: "name" | "property", key: string, content: string | null) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (content == null) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.content = content;
}

function setCanonical(href: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement("link");
    el.rel = "canonical";
    document.head.appendChild(el);
  }
  el.href = href;
}

function setJsonLd(data: Seo["jsonLd"]) {
  document.getElementById("page-ld")?.remove();
  if (!data) return;
  const el = document.createElement("script");
  el.type = "application/ld+json";
  el.id = "page-ld";
  // "<" can't end the script block early once escaped.
  el.textContent = JSON.stringify(data).replace(/</g, "\\u003c");
  document.head.appendChild(el);
}

export function applySeo(seo: Seo = {}) {
  const title = seo.title ? `${clip(seo.title, 60)} · ${SITE_NAME}` : DEFAULT_TITLE;
  const description = clip(seo.description || DEFAULT_DESCRIPTION, 160);
  const url = SITE_URL + (seo.path ?? location.pathname);
  const image = seo.image || DEFAULT_IMAGE;
  document.title = title;
  setMeta("name", "description", description);
  setMeta("name", "robots", seo.noindex ? "noindex, follow" : "index, follow, max-image-preview:large");
  setCanonical(url);
  setMeta("property", "og:title", title);
  setMeta("property", "og:description", description);
  setMeta("property", "og:url", url);
  setMeta("property", "og:image", image);
  setMeta("property", "og:type", "website");
  setMeta("name", "twitter:card", "summary_large_image");
  setMeta("name", "twitter:title", title);
  setMeta("name", "twitter:description", description);
  setMeta("name", "twitter:image", image);
  setJsonLd(seo.jsonLd);
}

/** Set this page's search and share tags; they reset when the page closes. */
export function useSeo(seo: Seo, deps: unknown[] = []) {
  useEffect(() => {
    applySeo(seo);
    return () => applySeo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seo.title, seo.description, seo.path, seo.image, seo.noindex, JSON.stringify(seo.jsonLd ?? null), ...deps]);
}

