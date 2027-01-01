import clsx from "clsx";
import { features } from "@/content/features";
import { sports } from "@/content/sports";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { HeroVisual } from "./HeroVisual";

export function Features() {
  return (
    <section id="features" aria-labelledby="features-title" className="bg-surface py-14 sm:py-24">
      <Container className="grid items-center gap-12 lg:grid-cols-[1.15fr_0.85fr]">
        <div>
          <SectionHeading
            id="features-title"
            align="left"
            eyebrow="Features"
            title="Everything you need to play more"
            description="One app for players and venue owners: find a venue, book a slot, pay online and check in."
          />

          <ul className="mt-10 grid gap-x-8 gap-y-7 sm:grid-cols-2">
            {features.map(({ title, description, icon: Icon, audience, showSports }) => {
              const owner = audience === "owner";
              return (
                <li key={title} className="flex gap-4">
                  <span
                    className={clsx(
                      "flex size-11 shrink-0 items-center justify-center rounded-xl",
                      owner ? "bg-violet-tint text-violet" : "bg-tint text-primary",
                    )}
                  >
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <div>
                    <h3 className="font-bold text-navy">{title}</h3>
                    {owner && (
                      <span className="mt-1 inline-block rounded-full bg-violet-tint px-3 py-0.5 text-xs font-bold text-violet">
                        For owners
                      </span>
                    )}
                    <p className="mt-1 leading-relaxed text-muted">{description}</p>
                    {showSports && (
                      <div className="mt-3 flex flex-wrap gap-2" aria-hidden>
                        {sports.map((sport) => (
                          <img key={sport.name} src={sport.icon} alt="" width={28} height={28} loading="lazy" decoding="async" className="size-7" />
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <HeroVisual />
      </Container>
    </section>
  );
}
