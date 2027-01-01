import { steps } from "@/content/howItWorks";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";

/**
 * Responsive behaviour:
 *  - mobile: vertical timeline (numbered node on the left, dashed line down to the next step)
 *  - sm/md: 2 x 2 grid of cards, numbered nodes above each card
 *  - lg: one row of 4, numbered nodes joined by a dashed horizontal line
 */
export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="on-dark bg-navy py-14 sm:py-24">
      <Container>
        <Reveal>
          <SectionHeading
            id="how-title"
            tone="inverse"
            eyebrow="How it works"
            title="From search to game day in four steps"
            description="Booking a game with ZURUV is simple."
          />
        </Reveal>

        <ol className="mt-10 sm:mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(({ title, description, icon: Icon }, index) => {
            const last = index === steps.length - 1;
            return (
              <li key={title} className="relative">
                <Reveal
                  delay={index * 100}
                  className="grid grid-cols-[3.5rem_1fr] gap-x-4 sm:grid-cols-1 sm:gap-y-5 sm:justify-items-center"
                >
                  <span
                    aria-hidden
                    className="relative z-10 flex size-14 items-center justify-center rounded-full bg-primary text-xl font-extrabold text-white shadow-card ring-8 ring-navy"
                  >
                    {index + 1}
                  </span>

                  <div className="group w-full rounded-2xl border border-line bg-white p-5 shadow-card sm:p-6 transition duration-200 hover:-translate-y-1 hover:border-primary/30 hover:shadow-card-hover motion-reduce:transition-none motion-reduce:hover:translate-y-0">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-tint text-primary transition-colors duration-200 group-hover:bg-primary group-hover:text-white">
                      <Icon aria-hidden className="size-5" />
                    </span>
                    <h3 className="mt-4 text-lg font-bold text-navy">
                      <span className="sr-only">Step {index + 1}: </span>
                      {title}
                    </h3>
                    <p className="mt-2 leading-relaxed text-muted">{description}</p>
                  </div>
                </Reveal>

                {!last && (
                  <>
                    {/* mobile: vertical dashed line from this node down to the next */}
                    <span
                      aria-hidden
                      className="absolute -bottom-6 left-[calc(1.75rem-1px)] top-14 border-l-2 border-dashed border-white/30 sm:hidden"
                    />
                    {/* desktop: horizontal dashed line to the next node (4 columns, gap-6) */}
                    <span
                      aria-hidden
                      className="absolute left-[calc(50%+2.25rem)] top-[calc(1.75rem-1px)] hidden w-[calc(100%-3rem)] border-t-2 border-dashed border-white/30 lg:block"
                    />
                  </>
                )}
              </li>
            );
          })}
        </ol>
      </Container>
    </section>
  );
}
