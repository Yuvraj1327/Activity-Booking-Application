// Prerenders every route into static HTML after `vite build` and `vite build --ssr`.
//
//   dist/index.html           ->  /
//   dist/privacy/index.html   ->  /privacy
//   dist/terms/index.html     ->  /terms
//   dist/404.html             ->  unknown paths (for static hosts that serve a 404.html)
//   dist/robots.txt           ->  always
//   dist/sitemap.xml          ->  only when VITE_SITE_URL is set (a sitemap needs absolute URLs)
//
// Why: search engines and social-link previews read the HTML, not the JavaScript-rendered DOM.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const dist = join(root, "dist");
const serverDir = join(root, "dist-server");

const { renderApp, headFor, siteFiles, pages } = await import(pathToFileURL(join(serverDir, "entry-server.js")).href);

const template = readFileSync(join(dist, "index.html"), "utf8");
for (const marker of ["<!--app-head-->", "<!--app-html-->"]) {
  if (!template.includes(marker)) throw new Error(`dist/index.html is missing ${marker}`);
}

// Preload the one font file the page always needs (its name contains a content hash).
const font = readdirSync(join(dist, "assets")).find((f) => /^plus-jakarta-sans-latin-wght-normal-.*\.woff2$/.test(f));
const preload = font
  ? `<link rel="preload" href="/assets/${font}" as="font" type="font/woff2" crossorigin />`
  : "";

// The build notes in index.html's <head> are for developers, not for the published page.
const stripBuildNotes = (html) => html.replace(/<!-- Title, description[\s\S]*?-->\s*/, "");

const write = (file, content) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

const outputs = [
  { key: "home", url: "/", file: join(dist, "index.html") },
  { key: "privacy", url: "/privacy", file: join(dist, "privacy", "index.html") },
  { key: "terms", url: "/terms", file: join(dist, "terms", "index.html") },
  { key: "notFound", url: "/__not-found__", file: join(dist, "404.html") },
];

for (const { key, url, file } of outputs) {
  const html = stripBuildNotes(template)
    .replace("<!--app-head-->", () => headFor(key, preload))
    .replace("<!--app-html-->", () => renderApp(url));
  write(file, html);
  console.log(`prerendered ${pages[key].path.padEnd(9)} -> ${file.replace(`${root}/`, "")}`);
}

write(join(dist, "robots.txt"), siteFiles.robots());
console.log("wrote dist/robots.txt");

const sitemap = siteFiles.sitemap();
if (sitemap) {
  write(join(dist, "sitemap.xml"), sitemap);
  console.log("wrote dist/sitemap.xml");
} else {
  console.warn(
    "WARNING: VITE_SITE_URL is not set, so canonical links, og:url, absolute og:image and sitemap.xml were skipped. " +
      "Set it to the official https origin and rebuild before launch.",
  );
}

rmSync(serverDir, { recursive: true, force: true });
