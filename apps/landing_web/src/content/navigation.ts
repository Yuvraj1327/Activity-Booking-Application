import { DOWNLOAD_TARGET_ID } from "@/config/site";

/** Navbar links. `id` is the DOM id of the homepage section the link scrolls to. */
export const navLinks = [
  { id: "home", label: "Home" },
  { id: "features", label: "Features" },
  { id: "how-it-works", label: "How It Works" },
  { id: "about", label: "About" },
  { id: "contact", label: "Contact" },
] as const;

const navSectionIds = navLinks.map((link) => link.id);

/**
 * Sections the scroll-spy watches. "owners" and "download" have no navbar link, but they are
 * watched so that scrolling into them clears the previous link's highlight instead of
 * leaving "About" lit.
 */
export const OWNERS_SECTION_ID = "owners";
export const spySectionIds: readonly string[] = [...navSectionIds, OWNERS_SECTION_ID, DOWNLOAD_TARGET_ID];

/** Where a homepage section link points: works from the homepage and from any other page. */
export const sectionHref = (id: string) => ({ pathname: "/", hash: `#${id}` });

/** Legal pages (routes defined in src/App.tsx). */
export const legalLinks = [
  { to: "/privacy", label: "Privacy Policy" },
  { to: "/terms", label: "Terms & Conditions" },
] as const;
