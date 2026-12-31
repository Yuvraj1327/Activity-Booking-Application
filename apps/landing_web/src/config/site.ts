/**
 * Central site configuration. Anything that must be VERIFIED before it goes public
 * lives here, so there is exactly one place to fill in. Every value below is `null`
 * until you set it, and the UI shows an honest "coming soon" / "not set up" state
 * for each `null` (nothing is ever linked to a guessed address).
 *
 * Set values in `.env` (VITE_*) or paste them below. Values that are not https URLs on
 * the expected host, or not a valid e-mail, are rejected and treated as `null`.
 *
 * STORE LINKS: no Google Play / App Store URL exists in this repository yet. Open the
 * live store listing yourself, then copy its URL. Known app identifier (NOT a store
 * link): com.zuruv.zuruv
 *
 * CONTACT: no support e-mail, social account or contact API exists in this repository.
 */

import { verifiedEmail, verifiedOrigin, verifiedUrl } from "@/lib/verify";

const env = import.meta.env;

export const siteConfig = {
  name: "ZURUV",
  tagline: "Discover. Book. Play.",
  /**
   * The official public origin of the website, e.g. https://example.com (no path). The domain is
   * not decided yet, so this is `null`: canonical links, og:url, absolute social-image URLs and the
   * sitemap are all left out until it is set (VITE_SITE_URL) and the site is rebuilt.
   */
  siteUrl: verifiedOrigin(env.VITE_SITE_URL),
  storeLinks: {
    // TODO(verify): set once the Google Play listing is live.
    googlePlay: verifiedUrl(env.VITE_GOOGLE_PLAY_URL, ["play.google.com"]),
    // TODO(verify): set once the App Store listing is live.
    appStore: verifiedUrl(env.VITE_APP_STORE_URL, ["apps.apple.com", "itunes.apple.com"]),
  },
  /**
   * "For venue owners" call to action. No owner sign-up page exists, so by default the
   * button scrolls to the app download section (owners register inside the ZURUV app:
   * they pick "Venue owner" when creating an account).
   */
  ownerCta: {
    label: "Get Started",
    // TODO(verify): optional https destination for venue owners.
    url: verifiedUrl(env.VITE_OWNER_SIGNUP_URL),
  },
  contact: {
    // TODO(verify): the real support e-mail address.
    email: verifiedEmail(env.VITE_CONTACT_EMAIL),
    /**
     * Endpoint that receives the contact form (see src/lib/contact.ts for the JSON it sends).
     * No such endpoint exists yet, so the form reports "not set up" instead of pretending to send.
     */
    formEndpoint: verifiedUrl(env.VITE_CONTACT_FORM_ENDPOINT),
  },
  // TODO(verify): real social profile URLs. Only the ones set here are shown.
  social: {
    instagram: verifiedUrl(env.VITE_SOCIAL_INSTAGRAM, ["instagram.com"]),
    facebook: verifiedUrl(env.VITE_SOCIAL_FACEBOOK, ["facebook.com"]),
    x: verifiedUrl(env.VITE_SOCIAL_X, ["x.com", "twitter.com"]),
    linkedin: verifiedUrl(env.VITE_SOCIAL_LINKEDIN, ["linkedin.com"]),
    youtube: verifiedUrl(env.VITE_SOCIAL_YOUTUBE, ["youtube.com"]),
  },
} as const;

const socialLabels = {
  instagram: "Instagram",
  facebook: "Facebook",
  x: "X",
  linkedin: "LinkedIn",
  youtube: "YouTube",
} as const;

/** Social profiles that actually have a verified URL (empty today). */
export const socialLinks: { label: string; url: string }[] = (
  Object.keys(socialLabels) as (keyof typeof socialLabels)[]
).flatMap((key) => {
  const url = siteConfig.social[key];
  return url ? [{ label: socialLabels[key], url }] : [];
});

/** Ids of the homepage sections that other components link to. */
export const DOWNLOAD_TARGET_ID = "download";
export const CONTACT_SECTION_ID = "contact";
