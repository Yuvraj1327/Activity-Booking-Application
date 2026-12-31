# Launch checklist: missing production information

Nothing here has been invented. Each item is something the site cannot honestly show until ZURUV supplies it.
Until then the site displays truthful fallbacks (shown in the right-hand column).

## 1. Information only ZURUV can provide

| # | Missing | Where to set it | What the site shows meanwhile |
|---|---|---|---|
| 1 | **Official domain** | `VITE_SITE_URL` (https origin, no path), then rebuild | No canonical link, `og:url`, absolute social image, JSON-LD url/logo or `sitemap.xml`; `robots.txt` has no `Sitemap:` line. Social card type falls back to `summary` |
| 2 | **Google Play listing URL** | `VITE_GOOGLE_PLAY_URL` | Disabled "Coming soon on Google Play" button (not a link) |
| 3 | **App Store listing URL** | `VITE_APP_STORE_URL` | Disabled "Coming soon on App Store" button |
| 4 | **Support e-mail** | `VITE_CONTACT_EMAIL` | Contact section says the support address "will be published here soon"; no mailto links |
| 5 | **Contact-form endpoint** (a real service that accepts the JSON in `src/lib/contact.ts`, allows this site's origin via CORS, and delivers to a monitored inbox) | `VITE_CONTACT_FORM_ENDPOINT` | Form validates, then says "not sent: message sending is not set up yet". It never claims success |
| 6 | **Social profiles** (Instagram, Facebook, X, LinkedIn, YouTube) | `VITE_SOCIAL_*` | No social links shown |
| 7 | **Venue-owner sign-up URL** (optional) | `VITE_OWNER_SIGNUP_URL` | "Get Started" scrolls to the download section (owners register in the app) |
| 8 | **Approved Privacy Policy** | `src/content/legal.ts` (`privacyPolicy`), then `LEGAL_APPROVED = true` | Draft banner, highlighted placeholders, `noindex` |
| 9 | **Approved Terms & Conditions** | `src/content/legal.ts` (`termsAndConditions`), then `LEGAL_APPROVED = true` | Same |
| 10 | **Real app screenshots** (optional but recommended) | replace the recreated hero screens in `src/components/sections/HeroVisual.tsx` | Recreated screens built from real onboarding artwork |
| 11 | **Official store badges** (optional) | Use the artwork from Google's and Apple's brand pages; do not recreate them | Plain ZURUV-styled buttons |
| 12 | **Brand colour confirmation** | `src/styles/index.css` `@theme` | Approximate colours from `zuruv_colors.dart` |

## 2. Legal text still to be decided (each is a `[[placeholder]]` in `src/content/legal.ts`)

Run `grep -o "\[\[[^]]*\]\]" src/content/legal.ts` for the live list. At the time of writing:

**Privacy Policy:** legal entity and data-controller details; privacy contact e-mail and postal address;
data-retention periods; user rights (access, correction, deletion) and the applicable data-protection law;
exactly which profile/contact data is collected; exactly what is shared with whom (final list of service
providers with role and location); exactly which payment details ZURUV itself receives or stores; any other
purposes or sharing; how changes are announced; effective date.

**Terms & Conditions:** legal entity and registered address; acceptance and eligibility wording; minimum age
and rules for under-age users; cancellation and refund policy (**business decision pending; do not publish
until approved**); owner cancellation rules and penalties; fees, taxes and platform charges; commission,
payouts, identity checks and venue approval; rules for promo/discount code use; ratings, reviews and owner
replies; prohibited conduct; suspension and termination; limitation of liability and disclaimers; governing
law, jurisdiction and dispute process; how changes are announced; support contact; effective date.

## 3. Hosting and deployment (not done; deployment needs explicit approval)

- [ ] Choose a host; serve `privacy/index.html` and `terms/index.html` at `/privacy` and `/terms`
- [ ] Serve `404.html` with status 404 for unknown URLs
- [ ] Set response headers: `X-Content-Type-Options: nosniff`, `frame-ancestors 'none'` (or `X-Frame-Options: DENY`), `Strict-Transport-Security`
- [ ] Cache `/assets/*` as immutable; keep HTML revalidating
- [ ] Set the `VITE_*` values in the host's build environment and rebuild (the build warns if `VITE_SITE_URL` is missing)
- [ ] If the contact endpoint is on another origin: enable CORS for the site origin there

## 4. Verify after setting the values (cannot be verified before they exist)

- [ ] Open each store URL on a real device; confirm it is the ZURUV listing
- [ ] Send a real test message through the contact form and confirm it arrives
- [ ] Open the support e-mail's mailto link and send a test
- [ ] Open every social link; confirm each is the official ZURUV profile
- [ ] Submit the sitemap in Google Search Console and Bing Webmaster Tools; check the social preview of the home page
- [ ] Re-run the Lighthouse and WebPageTest checks on the live URL (this project's tests are automated and do not replace a real-device pass)
- [ ] Legal review sign-off recorded, then `LEGAL_APPROVED = true`

## 5. Outside this project (reported, not changed)

- The mobile app says the privacy policy and terms are "pending legal review". The store listings will need the
  same approved documents (and, for Google Play and the App Store, a public privacy-policy URL: use `/privacy`
  once approved).
