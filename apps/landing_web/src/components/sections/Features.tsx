import clsx from "clsx";
import { features } from "@/content/features";
import { sports } from "@/content/sports";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";

export function Features() {
  return (
    <section id="features" aria-labelledby="features-title" className="bg-surface py-14 sm:py-24">
      <Container>
        <SectionHeading
          id="features-title"
          eyebrow="Features"
          title="Everything you need to play more"
          description="One app for players and venue owners: find a venue, book a slot, pay online and check in."
        />

        <ul className="mt-10 sm:mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ title, description, icon: Icon, audience, showSports }) => {
            const owner = audience === "owner";
            return (
              <li
                key={title}
                className="group flex flex-col rounded-2xl border border-line bg-white p-5 shadow-card sm:p-6 transition duration-200 hover:-translate-y-1 hover:border-primary/30 hover:shadow-card-hover motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <div className="flex items-start justify-between">
                  <span
                    className={clsx(
                      "flex size-12 items-center justify-center rounded-xl",
                      owner ? "bg-violet-tint text-violet" : "bg-tint text-primary",
                    )}
                  >
                    <Icon aria-hidden className="size-6" />
                  </span>
                  {owner && (
                    <span className="rounded-full bg-violet-tint px-3 py-1 text-xs font-bold text-violet">
                      For owners
                    </span>
                  )}
                </div>

                <h3 className="mt-5 text-lg font-bold text-navy">{title}</h3>
                <p className="mt-2 leading-relaxed text-muted">{description}</p>

                {showSports && (
                  <div className="mt-5 flex flex-wrap gap-2" aria-hidden>
                    {sports.map((sport) => (
                      <img key={sport.name} src={sport.icon} alt="" width={32} height={32} loading="lazy" decoding="async" className="size-8" />
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Container>
    </section>
  );
}
