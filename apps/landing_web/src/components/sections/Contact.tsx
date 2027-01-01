import { LifeBuoy, Mail, Share2 } from "lucide-react";
import type { ReactNode } from "react";
import { CONTACT_SECTION_ID, siteConfig, socialLinks } from "@/config/site";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { ContactForm } from "./ContactForm";

function InfoCard({ icon: Icon, title, children }: { icon: typeof Mail; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-4 rounded-2xl border border-line bg-white p-5 shadow-card">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-tint text-primary">
        <Icon aria-hidden className="size-5" />
      </span>
      <div className="min-w-0">
        <h3 className="font-bold text-navy">{title}</h3>
        <div className="mt-1 leading-relaxed text-muted">{children}</div>
      </div>
    </div>
  );
}

export function Contact() {
  const { email } = siteConfig.contact;

  return (
    <section id={CONTACT_SECTION_ID} aria-labelledby="contact-title" className="bg-surface py-14 sm:py-24">
      <Container>
        <Reveal>
          <SectionHeading
            id="contact-title"
            eyebrow="Contact"
            title="Get in Touch"
            description="Have questions about ZURUV or need help with bookings? We'd love to hear from you."
          />
        </Reveal>

        <div className="mt-10 sm:mt-14 grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-10">
          <Reveal className="space-y-4">
            <InfoCard icon={Mail} title="Email">
              {email ? (
                <a href={`mailto:${email}`} className="break-all font-semibold text-primary hover:underline">
                  {email}
                </a>
              ) : (
                <p>Our support email address will be published here soon.</p>
              )}
            </InfoCard>

            <InfoCard icon={LifeBuoy} title="Support">
              <p>
                Already using ZURUV? Open <strong className="font-semibold text-navy">Help &amp; support</strong> in
                the app to contact support, send feedback or report an issue.
              </p>
            </InfoCard>

            {socialLinks.length > 0 && (
              <InfoCard icon={Share2} title="Follow us">
                <ul className="flex flex-wrap gap-2">
                  {socialLinks.map((link) => (
                    <li key={link.label}>
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold text-ink transition-colors hover:border-primary hover:text-primary"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </InfoCard>
            )}
          </Reveal>

          <Reveal delay={100}>
            <ContactForm />
          </Reveal>
        </div>
      </Container>
    </section>
  );
}
