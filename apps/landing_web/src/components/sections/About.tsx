import { siteConfig } from "@/config/site";
import { about, values } from "@/content/about";
import playersAndVenue from "@/assets/about/players-and-venue.webp";
import { communityPhoto } from "@/content/photos";
import { Photo } from "@/components/ui/Photo";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";

export function About() {
  return (
    <section id="about" aria-labelledby="about-title" className="bg-surface py-14 sm:py-24">
      <Container className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <Reveal className="relative pb-16">
          <div className="overflow-hidden rounded-3xl shadow-card">
            <Photo src={communityPhoto.src} alt={communityPhoto.alt} width={960} height={640} className="aspect-[3/2] w-full" />
          </div>
          <div className="absolute bottom-0 right-3 w-44 rounded-2xl border border-line bg-white p-1.5 shadow-card sm:w-60">
            <img
              src={playersAndVenue}
              alt="Illustration of players with their sports gear connected to a sports venue, a map and a booking calendar"
              width={1200}
              height={800}
              loading="lazy"
              className="aspect-[3/2] w-full rounded-xl object-cover"
            />
          </div>
          <p className="absolute bottom-6 left-3 rounded-full border border-line bg-white px-5 py-2 text-sm font-bold text-primary shadow-card">
            {siteConfig.tagline}
          </p>
        </Reveal>

        <div>
          <Reveal>
            <SectionHeading
              id="about-title"
              align="left"
              eyebrow="About ZURUV"
              title={about.heading}
              description={about.intro}
            />

            <div className="mt-8 rounded-2xl border-l-4 border-primary bg-white p-5 shadow-card">
              <p className="text-sm font-semibold uppercase tracking-widest text-primary">Our mission</p>
              <p className="mt-2 text-lg font-medium leading-relaxed text-navy">{about.mission}</p>
            </div>
          </Reveal>

          <ul className="mt-8 space-y-5">
            {values.map(({ title, description, icon: Icon }, index) => (
              <li key={title}>
                <Reveal delay={index * 100} className="flex gap-4">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-tint text-primary">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <div>
                    <h3 className="font-bold text-navy">{title}</h3>
                    <p className="mt-1 leading-relaxed text-muted">{description}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  );
}
