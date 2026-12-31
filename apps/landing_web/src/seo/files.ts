import { sitemapPages } from "./meta";

/**
 * sitemap.xml needs absolute URLs, so it can only exist once the domain is known.
 * Returns null while `siteUrl` is null (the build then skips the file and says so).
 */
export function buildSitemap(siteUrl: string | null): string | null {
  if (!siteUrl) return null;
  const urls = sitemapPages()
    .map((page) => `  <url><loc>${siteUrl}${page.path === "/" ? "/" : page.path}</loc></url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/** robots.txt: crawling is allowed; the Sitemap line appears only when a sitemap exists. */
export function buildRobots(siteUrl: string | null): string {
  const lines = ["User-agent: *", "Allow: /"];
  if (siteUrl) lines.push("", `Sitemap: ${siteUrl}/sitemap.xml`);
  return `${lines.join("\n")}\n`;
}
