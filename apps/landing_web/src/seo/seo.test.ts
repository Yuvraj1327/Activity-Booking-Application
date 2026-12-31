import { describe, expect, it } from "vitest";
import { LEGAL_APPROVED, privacyPolicy, termsAndConditions } from "@/content/legal";
import { buildRobots, buildSitemap } from "./files";
import { contentSecurityPolicy, headTags, jsonLd, pages, renderHead, sitemapPages } from "./meta";

const NO_DOMAIN = { siteUrl: null };
const WITH_DOMAIN = { siteUrl: "https://example.org" }; // test value only, not a real ZURUV domain

const get = (tags: ReturnType<typeof headTags>, key: string) =>
  tags.find((tag) => (tag.kind === "meta" ? tag.key === key : tag.rel === key));

describe("page metadata", () => {
  it("gives every page a unique title and description within sensible lengths", () => {
    const all = Object.values(pages);
    expect(new Set(all.map((p) => p.title)).size).toBe(all.length);
    expect(new Set(all.map((p) => p.description)).size).toBe(all.length);
    for (const page of all) {
      expect(page.title.length, page.title).toBeLessThanOrEqual(60);
      expect(page.description.length, page.description).toBeLessThanOrEqual(160);
      expect(page.description.length).toBeGreaterThan(50);
    }
  });

  it("describes ZURUV as a sports venue discovery and booking platform", () => {
    expect(pages.home.description).toMatch(/sports venue discovery and booking/);
    expect(pages.privacy.description).toMatch(/sports venue discovery and booking/);
  });

  it("makes only the homepage indexable while the legal text is a draft", () => {
    expect(LEGAL_APPROVED).toBe(false);
    expect(pages.home.indexable).toBe(true);
    expect(pages.privacy.indexable).toBe(false);
    expect(pages.terms.indexable).toBe(false);
    expect(pages.notFound.indexable).toBe(false);
  });
});

describe("head tags", () => {
  it("includes description, robots, Open Graph and Twitter tags", () => {
    const tags = headTags(pages.home, NO_DOMAIN);
    for (const key of ["description", "robots", "og:title", "og:description", "og:type", "og:site_name", "twitter:card"]) {
      expect(get(tags, key), key).toBeTruthy();
    }
    expect(get(tags, "robots")).toMatchObject({ content: "index,follow" });
  });

  it("omits every domain-dependent tag while the domain is unknown (nothing is invented)", () => {
    const tags = headTags(pages.home, NO_DOMAIN);
    for (const key of ["canonical", "og:url", "og:image", "twitter:image"]) expect(get(tags, key), key).toBeUndefined();
    // No image URL, so no large-image card either.
    expect(get(tags, "twitter:card")).toMatchObject({ content: "summary" });
  });

  it("adds canonical, og:url and absolute image URLs once the domain is set", () => {
    const tags = headTags(pages.home, WITH_DOMAIN);
    expect(get(tags, "canonical")).toMatchObject({ href: "https://example.org/" });
    expect(get(tags, "og:url")).toMatchObject({ content: "https://example.org/" });
    expect(get(tags, "og:image")).toMatchObject({ content: "https://example.org/og-image.jpg" });
    expect(get(tags, "og:image:width")).toMatchObject({ content: "1200" });
    expect(get(tags, "twitter:image")).toMatchObject({ content: "https://example.org/og-image.jpg" });
    expect(get(tags, "twitter:card")).toMatchObject({ content: "summary_large_image" });
  });

  it("marks non-indexable pages noindex and gives them no canonical", () => {
    const tags = headTags(pages.privacy, WITH_DOMAIN);
    expect(get(tags, "robots")).toMatchObject({ content: "noindex,follow" });
    expect(get(tags, "canonical")).toBeUndefined();
    expect(get(tags, "og:url")).toBeUndefined();
  });

  it("escapes HTML in rendered tags", () => {
    const html = renderHead(pages.terms, NO_DOMAIN);
    expect(html).toContain("<title>Terms &amp; Conditions | ZURUV</title>");
    expect(html).not.toContain("Terms & Conditions | ZURUV</title>");
  });
});

describe("structured data", () => {
  it("is on the home page only and valid JSON that closes no script tag", () => {
    const home = renderHead(pages.home, NO_DOMAIN);
    expect(home).toContain('<script type="application/ld+json">');
    const json = home.match(/<script type="application\/ld\+json">(.*)<\/script>/s)![1];
    expect(() => JSON.parse(json)).not.toThrow();
    expect(json).not.toContain("</");
    expect(renderHead(pages.privacy, NO_DOMAIN)).not.toContain("ld+json");
  });

  it("contains no unverifiable claims (ratings, reviews, prices, store links, addresses)", () => {
    const text = JSON.stringify(jsonLd(WITH_DOMAIN));
    for (const word of ["aggregateRating", "review", "offers", "price", "sameAs", "address", "telephone", "play.google", "apple.com"]) {
      expect(text.toLowerCase(), word).not.toContain(word.toLowerCase());
    }
  });

  it("only includes url and logo once the domain is known", () => {
    const without = JSON.stringify(jsonLd(NO_DOMAIN));
    expect(without).not.toContain('"url"');
    expect(without).not.toContain('"logo"');
    const withUrl = JSON.stringify(jsonLd(WITH_DOMAIN));
    expect(withUrl).toContain('"url":"https://example.org/"');
  });
});

describe("content security policy", () => {
  it("allows only same-origin scripts and blocks objects and framing of forms", () => {
    const csp = contentSecurityPolicy(NO_DOMAIN);
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain("connect-src 'self'");
  });

  it("allows the contact endpoint's origin, and only that, when one is configured", () => {
    expect(contentSecurityPolicy({ siteUrl: null, contactOrigin: "https://api.example.org" })).toContain(
      "connect-src 'self' https://api.example.org",
    );
  });
});

describe("sitemap.xml and robots.txt", () => {
  it("has no sitemap until the domain is known, and robots.txt still allows crawling", () => {
    expect(buildSitemap(null)).toBeNull();
    const robots = buildRobots(null);
    expect(robots).toContain("User-agent: *");
    expect(robots).toContain("Allow: /");
    expect(robots).not.toContain("Sitemap:");
  });

  it("lists only indexable pages with absolute URLs once the domain is known", () => {
    const xml = buildSitemap("https://example.org")!;
    expect(xml).toContain("<loc>https://example.org/</loc>");
    expect(xml).not.toContain("/privacy");
    expect(xml).not.toContain("/terms");
    expect(xml).not.toContain("404");
    expect(buildRobots("https://example.org")).toContain("Sitemap: https://example.org/sitemap.xml");
    expect(sitemapPages().map((p) => p.key)).toEqual(["home"]);
  });
});

describe("legal approval flag", () => {
  const text = JSON.stringify([privacyPolicy, termsAndConditions]);

  it("is only true when no placeholder remains", () => {
    if (LEGAL_APPROVED) expect(text).not.toContain("[[");
    else expect(text).toContain("[[");
  });
});
