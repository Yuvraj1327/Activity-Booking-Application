import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Download, Menu, X } from "lucide-react";
import { Link, useLocation } from "react-router";
import logo from "@/assets/brand/logo.webp";
import { DOWNLOAD_TARGET_ID } from "@/config/site";
import { navLinks, sectionHref, spySectionIds } from "@/content/navigation";
import { useScrollSpy } from "@/hooks/useScrollSpy";
import { useScrolled } from "@/hooks/useScrolled";
import { ButtonLink } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";

const MENU_ID = "mobile-menu";
const NO_SECTIONS: readonly string[] = [];

export function Navbar() {
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const scrolled = useScrolled();
  // Sections only exist on the homepage: elsewhere nothing is highlighted.
  const isHome = useLocation().pathname === "/";
  const spied = useScrollSpy(isHome ? spySectionIds : NO_SECTIONS, "home");
  const active = isHome ? spied : null;

  // Escape closes the mobile menu.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus(); // return focus to the button that opened the menu
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const close = () => setOpen(false);

  return (
    <header
      className={clsx(
        "sticky top-0 z-50 border-b bg-white/85 backdrop-blur-md transition-shadow duration-200",
        scrolled || open ? "border-line shadow-sm" : "border-transparent",
      )}
    >
      <Container className="flex h-16 items-center justify-between gap-6">
        <Link to="/" aria-label="ZURUV home" className="shrink-0 rounded-md" onClick={close}>
          <img src={logo} alt="ZURUV" width={171} height={36} className="h-9 w-auto" />
        </Link>

        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {navLinks.map((link) => (
              <li key={link.id}>
                <Link
                  to={sectionHref(link.id)}
                  aria-current={active === link.id ? "location" : undefined}
                  className={clsx(
                    "rounded-full px-4 py-2 text-sm font-semibold transition-colors duration-200",
                    active === link.id
                      ? "bg-tint text-primary underline decoration-2 underline-offset-[6px]"
                      : "text-ink/75 hover:bg-surface hover:text-primary",
                  )}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-2">
          {/* Wrapper hides it: "hidden" on the button itself loses to its own "inline-flex". */}
          <div className="hidden sm:block">
            <ButtonLink to={sectionHref(DOWNLOAD_TARGET_ID)}>
            <Download aria-hidden className="size-4" />
            Download App
          </ButtonLink>
          </div>
          <button
            ref={toggleRef}
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-full text-ink hover:bg-surface lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls={MENU_ID}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X aria-hidden className="size-6" /> : <Menu aria-hidden className="size-6" />}
          </button>
        </div>
      </Container>

      {open && (
        <div id={MENU_ID} className="max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain border-t border-line bg-white lg:hidden">
          <Container className="py-4">
            <nav aria-label="Mobile">
              <ul className="flex flex-col gap-1">
                {navLinks.map((link) => (
                  <li key={link.id}>
                    <Link
                      to={sectionHref(link.id)}
                      onClick={close}
                      aria-current={active === link.id ? "location" : undefined}
                      className={clsx(
                        "block rounded-xl border-l-4 px-4 py-3 text-base font-semibold",
                        active === link.id
                          ? "border-primary bg-tint text-primary"
                          : "border-transparent text-ink hover:bg-surface",
                      )}
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <ButtonLink to={sectionHref(DOWNLOAD_TARGET_ID)} size="lg" className="mt-4 w-full" onClick={close}>
              <Download aria-hidden className="size-5" />
              Download App
            </ButtonLink>
          </Container>
        </div>
      )}
    </header>
  );
}
