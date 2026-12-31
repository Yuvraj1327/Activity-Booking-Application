# ZURUV landing page

Marketing website for ZURUV. Standalone Vite + React + TypeScript + Tailwind CSS 4 project:
it shares no code with the mobile app, admin console or backend, and needs no backend or database.

```bash
cd apps/landing_web
npm install
npm run dev         # http://localhost:5173
npm run lint && npm run typecheck && npm test && npm run build
```

`npm test` runs Vitest. On this repo's Macs, Vitest fails on the default Node 22.12 (undici zstd error),
so run it with Homebrew's Node: `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm test`. CI uses Node 22 latest.

**Before launching, work through [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md).** It lists every piece of
information the site is still missing.

## Pages

| Route | Page |
|---|---|
| `/` | Homepage: Hero, Features, How It Works, About, For Venue Owners, Download, Contact |
| `/privacy` | Privacy Policy (**draft**, see below) |
| `/terms` | Terms & Conditions (**draft**, see below) |
| anything else | 404 |

Section links are `/#features`, `/#download`, etc., so they also work from the legal pages.

## Build output and hosting

`npm run build` type-checks, builds the client, builds a server bundle of the same components, and then
**prerenders** every page to static HTML (`scripts/prerender.mjs`). `dist/` contains:

- `index.html`, `privacy/index.html`, `terms/index.html`: full content and per-page metadata with no JavaScript needed
  (what search engines and link previews read). The browser then hydrates them.
- `404.html`: the not-found page. Configure the host to serve it with **status 404** for unknown paths.
- `robots.txt`, and `sitemap.xml` (only when `VITE_SITE_URL` is set; the build prints a warning otherwise).

Host requirements: serve `/privacy` from `privacy/index.html` ("clean URLs", on by default on most static hosts),
and set these as **response headers** (a `<meta>` tag cannot do them):

- `X-Content-Type-Options: nosniff`
- `Content-Security-Policy: frame-ancestors 'none'` (or `X-Frame-Options: DENY`) to prevent clickjacking
- `Strict-Transport-Security` once HTTPS is live
- Long-lived `Cache-Control: immutable` for `/assets/*` (hashed names); short or revalidate for the HTML files

The prerendered HTML already carries a `<meta>` Content-Security-Policy (scripts, styles, images and fonts only from
the site itself; `connect-src` only the contact endpoint's origin, if one is configured) and a referrer policy.
There are no third-party scripts, analytics or trackers.

## Things you must fill in (all empty today; the site shows honest "coming soon" / "not set up" states)

Set in `.env` (see `.env.example`) or in the host's build environment, then rebuild. Invalid values are ignored.
These are public values: Vite embeds `VITE_*` variables in the browser bundle, so **never put secrets in them**.

| Variable | What |
|---|---|
| `VITE_SITE_URL` | Official https origin (no path). Enables canonical links, `og:url`, absolute social-image URLs, JSON-LD `url`/`logo`, sitemap |
| `VITE_GOOGLE_PLAY_URL`, `VITE_APP_STORE_URL` | Store listing URLs, only once the listings are live |
| `VITE_CONTACT_EMAIL` | Real support address (enables mailto links) |
| `VITE_CONTACT_FORM_ENDPOINT` | https endpoint for the contact form. None exists yet, so the form says it cannot send. Request shape: `src/lib/contact.ts` |
| `VITE_SOCIAL_*` | Instagram, Facebook, X, LinkedIn, YouTube profile URLs; only those set are shown |
| `VITE_OWNER_SIGNUP_URL` | Optional; otherwise "Get Started" scrolls to the download section |

## Legal pages are drafts

No approved privacy policy or terms exist in the repository (the mobile app itself says they are "pending
legal review"; the real text would be published through the admin console). `src/content/legal.ts` holds a
clearly marked draft: facts are limited to what the app verifiably does, and everything that is a legal or
business commitment is a highlighted `[[placeholder]]`.

While `LEGAL_APPROVED` in that file is `false` (the default), the legal pages show a "Draft: not yet approved"
banner, are `noindex`, and stay out of the sitemap. After replacing the text with the approved version and
removing every `[[placeholder]]`, set `LEGAL_APPROVED = true` to remove the banner and allow indexing.

## Layout

- `src/config/site.ts`: values that must be verified before going public
- `src/content/`: all copy (navigation, features, steps, about, owners, sports, legal)
- `src/components/layout|sections|ui`, `src/pages/`: Navbar, Footer, sections, pages, primitives
- `src/seo/`: page metadata, JSON-LD, CSP, sitemap and robots builders; `src/entry-server.tsx` is the prerender entry
- `src/lib/`: URL/e-mail verification, contact form logic
- `src/assets/`: optimized WebP copies of assets from the mobile app and admin console (originals untouched)
- `public/`: favicon, touch icons, social-share image (`og-image.jpg`, composed from the real logo and app artwork)
- `src/styles/index.css`: brand tokens (`@theme`)

Brand colours come from `packages/flutter_shared/lib/src/theme/zuruv_colors.dart`, which marks them as
approximate; confirm them with the brand owner. The hero phone screens are recreated from the app's real
onboarding artwork and copy; they are not screenshots (none exist yet). Swap in real screenshots when available.

## Tests

`npm test` covers: link/URL/e-mail verification, contact validation and submission (no fake success), config
defaults and configured states, SEO tags/sitemap/robots/JSON-LD, prerender and hydration without console
warnings, navigation and mobile menu, scroll-reveal and reduced motion, WCAG colour contrast, and hygiene
(no stray env variables, no secrets, asset and dependency checks). They run in jsdom; there are no browser tests.
