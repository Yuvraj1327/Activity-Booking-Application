import type { ReactNode } from "react";
import { Link } from "react-router";
import logoDark from "@/assets/brand/logo-dark.webp";
import { CONTACT_SECTION_ID, siteConfig, socialLinks } from "@/config/site";
import { legalLinks, navLinks, sectionHref } from "@/content/navigation";
import { photoCredits } from "@/content/photos";
import { Container } from "@/components/ui/Container";

const linkClass = "inline-block rounded py-2.5 text-white/70 sm:py-1 transition-colors duration-200 hover:text-white";

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="text-sm font-bold uppercase tracking-widest text-white">{title}</h2>
      <ul className="mt-2 text-sm sm:mt-3 sm:space-y-1">{children}</ul>
    </div>
  );
}

/** A store link when a verified URL exists, otherwise plain "coming soon" text (never a fake link). */
function StoreLink({ name, href }: { name: string; href: string | null }) {
  return (
    <li>
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
          {name}
        </a>
      ) : (
        <span className="inline-block py-2.5 text-white/60 sm:py-1">
          {name} <span className="text-xs">(coming soon)</span>
        </span>
      )}
    </li>
  );
}

export function Footer() {
  const { googlePlay, appStore } = siteConfig.storeLinks;
  const { email } = siteConfig.contact;
  // Rendered on each visit, so the year is always current.
  const year = new Date().getFullYear();

  return (
    <footer className="on-dark bg-navy text-white">
      <Container className="py-12 sm:py-16">
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:gap-12 lg:grid-cols-[1.5fr_1fr_1fr_1fr_1.2fr]">
          <div className="col-span-2 lg:col-span-1">
            <Link to="/" aria-label="ZURUV home" className="inline-block rounded-md">
              <img src={logoDark} alt="ZURUV" width={171} height={36} loading="lazy" decoding="async" className="h-9 w-auto" />
            </Link>
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-white/70">
              ZURUV is a sports venue discovery and booking platform for players and venue owners.
            </p>
          </div>

          <nav aria-label="Footer quick links">
            <Column title="Quick links">
              {navLinks.map((link) => (
                <li key={link.id}>
                  <Link to={sectionHref(link.id)} className={linkClass}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </Column>
          </nav>

          <Column title="Download">
            <StoreLink name="Google Play" href={googlePlay} />
            <StoreLink name="App Store" href={appStore} />
          </Column>

          <nav aria-label="Legal">
            <Column title="Legal">
              {legalLinks.map((link) => (
                <li key={link.to}>
                  <Link to={link.to} className={linkClass}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </Column>
          </nav>

          <Column title="Contact">
            <li>
              {email ? (
                <a href={`mailto:${email}`} className={`${linkClass} break-all`}>
                  {email}
                </a>
              ) : (
                <Link to={sectionHref(CONTACT_SECTION_ID)} className={linkClass}>
                  Contact form
                </Link>
              )}
            </li>
            {socialLinks.map((link) => (
              <li key={link.label}>
                <a href={link.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  {link.label}
                </a>
              </li>
            ))}
          </Column>
        </div>

        <div className="mt-12 border-t border-white/10 pt-6 text-sm text-white/60">
          <p>
            {/* The year is fixed at build time in the prerendered HTML and recomputed in the browser. */}
            <span suppressHydrationWarning>&copy; {year}</span> {siteConfig.name}. All rights reserved.
          </p>
          <details className="mt-3">
            <summary className="cursor-pointer py-1">Photo credits</summary>
            <p className="mt-2">Photographs are cropped and resized. Other photos are public domain (CC0).</p>
            <ul className="mt-2 space-y-1">
              {photoCredits.map((credit) => (
                <li key={credit.source}>
                  {credit.subject}:{" "}
                  <a href={credit.source} target="_blank" rel="noopener noreferrer" className="underline">
                    {credit.author}
                  </a>
                  ,{" "}
                  <a href={credit.licenceUrl} target="_blank" rel="noopener noreferrer" className="underline">
                    {credit.licence}
                  </a>
                </li>
              ))}
            </ul>
          </details>
        </div>
      </Container>
    </footer>
  );
}
