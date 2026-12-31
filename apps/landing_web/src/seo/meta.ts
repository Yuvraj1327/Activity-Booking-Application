import { LEGAL_APPROVED } from "@/content/legal";

/** Pure SEO helpers (no React, no DOM) so they can run at build time and in tests. */

export type PageKey = "home" | "privacy" | "terms" | "notFound";

export type PageMeta = {
  key: PageKey;
  /** Public path. The not-found page has none of its own and is written to 404.html. */
  path: string;
  title: string;
  description: string;
  /** false: `noindex`, no canonical, left out of the sitemap. */
  indexable: boolean;
};

export const SOCIAL_IMAGE = { path: "/og-image.jpg", width: 1200, height: 630 } as const;

export const pages: Record<PageKey, PageMeta> = {
  home: {
    key: "home",
    path: "/",
    title: "ZURUV | Find and Book Sports Venues Near You",
    description:
      "ZURUV is a sports venue discovery and booking app. Find courts, turfs, gyms and pools near you, check live availability, then book and pay online.",
    indexable: true,
  },
  privacy: {
    key: "privacy",
    path: "/privacy",
    title: "Privacy Policy | ZURUV",
    description: "Privacy Policy for the ZURUV sports venue discovery and booking app and website.",
    indexable: LEGAL_APPROVED,
  },
  terms: {
    key: "terms",
    path: "/terms",
    title: "Terms & Conditions | ZURUV",
    description: "Terms & Conditions for using the ZURUV sports venue discovery and booking app and website.",
    indexable: LEGAL_APPROVED,
  },
  notFound: {
    key: "notFound",
    path: "/404",
    title: "Page not found | ZURUV",
    description: "This page could not be found. Go back to the ZURUV home page.",
    indexable: false,
  },
};

export type HeadContext = {
  /** Official origin, or null while the domain is undecided. */
  siteUrl: string | null;
  /** Origin the contact form posts to, if one is configured (allowed by the CSP). */
  contactOrigin?: string | null;
};

export type HeadTag =
  | { kind: "meta"; attr: "name" | "property"; key: string; content: string }
  | { kind: "link"; rel: string; href: string; extra?: Record<string, string> };

const absolute = (siteUrl: string, path: string) => `${siteUrl}${path === "/" ? "/" : path}`;

/** The metadata tags for a page, as data. The build writes them as HTML; the browser syncs them on navigation. */
export function headTags(page: PageMeta, ctx: HeadContext): HeadTag[] {
  const tags: HeadTag[] = [
    { kind: "meta", attr: "name", key: "description", content: page.description },
    { kind: "meta", attr: "name", key: "robots", content: page.indexable ? "index,follow" : "noindex,follow" },
    { kind: "meta", attr: "property", key: "og:type", content: "website" },
    { kind: "meta", attr: "property", key: "og:site_name", content: "ZURUV" },
    { kind: "meta", attr: "property", key: "og:title", content: page.title },
    { kind: "meta", attr: "property", key: "og:description", content: page.description },
    // A large-image card needs an absolute image URL, which needs the site domain.
    { kind: "meta", attr: "name", key: "twitter:card", content: ctx.siteUrl ? "summary_large_image" : "summary" },
    { kind: "meta", attr: "name", key: "twitter:title", content: page.title },
    { kind: "meta", attr: "name", key: "twitter:description", content: page.description },
  ];

  if (ctx.siteUrl) {
    const image = `${ctx.siteUrl}${SOCIAL_IMAGE.path}`;
    if (page.indexable) {
      tags.push({ kind: "link", rel: "canonical", href: absolute(ctx.siteUrl, page.path) });
      tags.push({ kind: "meta", attr: "property", key: "og:url", content: absolute(ctx.siteUrl, page.path) });
    }
    tags.push(
      { kind: "meta", attr: "property", key: "og:image", content: image },
      { kind: "meta", attr: "property", key: "og:image:width", content: String(SOCIAL_IMAGE.width) },
      { kind: "meta", attr: "property", key: "og:image:height", content: String(SOCIAL_IMAGE.height) },
      {
        kind: "meta",
        attr: "property",
        key: "og:image:alt",
        content: "ZURUV logo with the line Discover. Book. Play. and an illustration of players and a sports venue",
      },
      { kind: "meta", attr: "name", key: "twitter:image", content: image },
    );
  }
  return tags;
}

/**
 * Structured data for the home page. Only facts that are certain: the site name and what it is.
 * No ratings, reviews, prices, store links or addresses; `url`/`logo` only once the domain is known.
 */
export function jsonLd(ctx: HeadContext): object {
  const org: Record<string, unknown> = { "@type": "Organization", "@id": "#organization", name: "ZURUV" };
  const site: Record<string, unknown> = {
    "@type": "WebSite",
    name: "ZURUV",
    description: pages.home.description,
    inLanguage: "en",
    publisher: { "@id": "#organization" },
  };
  if (ctx.siteUrl) {
    org.url = `${ctx.siteUrl}/`;
    org.logo = `${ctx.siteUrl}/icon-192.png`;
    site.url = `${ctx.siteUrl}/`;
  }
  return { "@context": "https://schema.org", "@graph": [org, site] };
}

/** Content-Security-Policy for the static site. `frame-ancestors` cannot be set in a meta tag: set it as a header. */
export function contentSecurityPolicy(ctx: HeadContext): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "style-src-attr 'unsafe-inline'", // React inline style attributes (stagger delays)
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${ctx.contactOrigin ? ` ${ctx.contactOrigin}` : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Everything that goes into <head> for a page, as an HTML string (written at build time). */
export function renderHead(page: PageMeta, ctx: HeadContext, extra = ""): string {
  const lines: string[] = [`<title>${escapeHtml(page.title)}</title>`];
  for (const tag of headTags(page, ctx)) {
    if (tag.kind === "meta") {
      lines.push(`<meta ${tag.attr}="${escapeHtml(tag.key)}" content="${escapeHtml(tag.content)}" />`);
    } else {
      lines.push(`<link rel="${escapeHtml(tag.rel)}" href="${escapeHtml(tag.href)}" />`);
    }
  }
  lines.push(`<meta http-equiv="Content-Security-Policy" content="${escapeHtml(contentSecurityPolicy(ctx))}" />`);
  lines.push('<meta name="referrer" content="strict-origin-when-cross-origin" />');
  if (page.key === "home") {
    // "<" is escaped so the JSON can never close the script tag.
    const json = JSON.stringify(jsonLd(ctx)).replace(/</g, "\\u003c");
    lines.push(`<script type="application/ld+json">${json}</script>`);
  }
  if (extra) lines.push(extra);
  return lines.join("\n    ");
}

/** Pages that belong in the sitemap: indexable only. */
export const sitemapPages = (): PageMeta[] => Object.values(pages).filter((page) => page.indexable);
