/**
 * Build-time entry used by scripts/prerender.mjs (`vite build --ssr`). It renders each route to
 * static HTML so the content and the SEO tags are in the page before any JavaScript runs.
 * Not part of the browser bundle.
 */
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router";
import { AppRoutes } from "@/App";
import { ErrorBoundary } from "@/components/layout/ErrorBoundary";
import { siteConfig } from "@/config/site";
import { buildRobots, buildSitemap } from "@/seo/files";
import { pages, renderHead } from "@/seo/meta";
import type { PageKey } from "@/seo/meta";

export function renderApp(url: string): string {
  return renderToString(
    <ErrorBoundary>
      <StaticRouter location={url}>
        <AppRoutes />
      </StaticRouter>
    </ErrorBoundary>,
  );
}

export function headFor(key: PageKey, extra = ""): string {
  const endpoint = siteConfig.contact.formEndpoint;
  return renderHead(
    pages[key],
    { siteUrl: siteConfig.siteUrl, contactOrigin: endpoint ? new URL(endpoint).origin : null },
    extra,
  );
}

export const siteFiles = {
  sitemap: () => buildSitemap(siteConfig.siteUrl),
  robots: () => buildRobots(siteConfig.siteUrl),
  siteUrl: siteConfig.siteUrl,
};

export { pages };
