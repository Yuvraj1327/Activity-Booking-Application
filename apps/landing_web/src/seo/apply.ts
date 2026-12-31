import { headTags, pages } from "./meta";
import type { HeadContext, HeadTag, PageMeta } from "./meta";

const selectorFor = (tag: HeadTag) =>
  tag.kind === "meta" ? `meta[${tag.attr}="${tag.key}"]` : `link[rel="${tag.rel}"]`;

/** Every selector this module may manage: the union over all pages with a known domain. */
const MANAGED = new Set(
  Object.values(pages).flatMap((page) => headTags(page, { siteUrl: "https://placeholder.invalid" }).map(selectorFor)),
);

/**
 * Keeps <head> in step with the current page during in-app (client-side) navigation.
 * The first load already has the right tags, written into the HTML at build time.
 */
export function applyPageMeta(page: PageMeta, ctx: HeadContext): void {
  document.title = page.title;
  const wanted = headTags(page, ctx);
  const wantedSelectors = new Set(wanted.map(selectorFor));

  for (const tag of wanted) {
    const selector = selectorFor(tag);
    let el = document.head.querySelector(selector);
    if (!el) {
      el = document.createElement(tag.kind === "meta" ? "meta" : "link");
      if (tag.kind === "meta") el.setAttribute(tag.attr, tag.key);
      else el.setAttribute("rel", tag.rel);
      document.head.appendChild(el);
    }
    el.setAttribute(tag.kind === "meta" ? "content" : "href", tag.kind === "meta" ? tag.content : tag.href);
  }

  // Remove managed tags that do not apply to this page (e.g. canonical on the 404 page).
  for (const selector of MANAGED) {
    if (!wantedSelectors.has(selector)) document.head.querySelector(selector)?.remove();
  }

  // Structured data belongs to the home page only.
  if (page.key !== "home") document.head.querySelector('script[type="application/ld+json"]')?.remove();
}
