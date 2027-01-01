import { ArrowRight, QrCode } from "lucide-react";
import { DOWNLOAD_TARGET_ID, siteConfig } from "@/config/site";
import { OWNERS_SECTION_ID, sectionHref } from "@/content/navigation";
import { capabilities, ownersCopy } from "@/content/owners";
import manageBookings from "@/assets/owners/manage-bookings.webp";
import listVenue from "@/assets/owners/list-venue.webp";
import { ButtonLink } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";

export function ForOwners() {
  const { label, url } = siteConfig.ownerCta;
  // Configured destination if there is one; otherwise the download section (owners sign up in the app).
  const external = url !== null;

  return (
    <section
      id={OWNERS_SECTION_ID}
      aria-labelledby="owners-title"
      className="on-dark overflow-hidden bg-navy py-14 text-white sm:py-24"
    >
      <Container className="grid items-center gap-14 lg:grid-cols-[1fr_1.05fr] lg:gap-16">
        <div>
          <Reveal>
            <SectionHeading
              id="owners-title"
              align="left"
              tone="inverse"
              eyebrow={ownersCopy.eyebrow}
              title={ownersCopy.heading}
              description={ownersCopy.description}
            />
          </Reveal>

          <ul className="mt-9 space-y-5">
            {capabilities.map(({ title, description, icon: Icon }, index) => (
              <li key={title}>
                <Reveal delay={index * 80} className="flex gap-4">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-violet-300">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <div>
                    <h3 className="font-bold text-white">{title}</h3>
                    <p className="mt-1 leading-relaxed text-white/70">{description}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ul>

          <Reveal className="mt-10 flex flex-col items-start gap-3">
            <ButtonLink
              variant="light"
              size="lg"
              {...(url
                ? { href: url, target: "_blank", rel: "noopener noreferrer" }
                : { to: sectionHref(DOWNLOAD_TARGET_ID) })}
            >
              {label}
              <ArrowRight aria-hidden className="size-5" />
            </ButtonLink>
            {!external && <p className="text-sm text-white/60">{ownersCopy.ctaHint}</p>}
          </Reveal>
        </div>

        {/* Visual: real ZURUV owner illustrations (calendar + bookings, venue listing) */}
        <Reveal delay={150} className="relative pb-8 sm:pb-10">
          <div className="rounded-3xl bg-white p-2 shadow-phone sm:p-3">
            <img
              src={manageBookings}
              alt="Illustration of a sports venue next to a booking calendar with confirmed bookings"
              width={1200}
              height={800}
              loading="lazy"
              className="aspect-[3/2] w-full rounded-2xl object-cover"
            />
          </div>

          <div className="absolute bottom-0 left-3 w-40 rounded-2xl bg-white p-1.5 shadow-phone sm:-left-6 sm:w-56">
            <img
              src={listVenue}
              alt="Illustration of a venue listing with photo and checklist"
              width={1200}
              height={800}
              loading="lazy"
              className="aspect-[3/2] w-full rounded-xl object-cover"
            />
          </div>

          <div className="absolute -top-4 right-3 flex items-center gap-3 rounded-2xl bg-white py-2.5 pl-2.5 pr-4 text-navy shadow-phone sm:-right-3">
            <span className="flex size-9 items-center justify-center rounded-xl bg-violet-tint text-violet">
              <QrCode aria-hidden className="size-[18px]" />
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-[13px] font-bold">QR check-in</span>
              <span className="text-[11px] text-muted">Scan in the app</span>
            </span>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
