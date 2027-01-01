import { siteConfig } from "@/config/site";
import { Container } from "@/components/ui/Container";
import { StoreButton } from "@/components/ui/StoreButton";
import { HeroVisual } from "./HeroVisual";

export function Hero() {
  const { googlePlay, appStore } = siteConfig.storeLinks;

  return (
    <section id="home" aria-labelledby="hero-title" className="relative overflow-hidden">
      {/* Single soft brand glow behind the headline; deliberately subtle. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-[28rem] w-[60rem] -translate-x-1/2 rounded-full bg-tint opacity-70 blur-3xl"
      />

      <Container className="relative grid items-center gap-10 py-10 sm:gap-12 sm:py-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8 lg:py-24">
        <div className="text-center lg:text-left">
          <p className="inline-flex items-center rounded-full border border-line bg-white px-4 py-1.5 text-sm font-semibold text-primary shadow-sm">
            {siteConfig.tagline}
          </p>

          <h1
            id="hero-title"
            className="mt-5 text-balance text-[2rem] font-extrabold min-[400px]:text-4xl sm:mt-6 leading-[1.08] tracking-tight text-navy sm:text-5xl lg:text-6xl"
          >
            Discover Sports. Book Your Game. <span className="text-brand-gradient">Play More.</span>
          </h1>

          <p className="mx-auto mt-4 max-w-xl text-base sm:mt-6 sm:text-lg leading-relaxed text-muted lg:mx-0">
            Find sports venues around you, explore activities, and book your next game effortlessly with
            ZURUV.
          </p>

          <div
            className="mt-7 flex sm:mt-9 flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start"
          >
            <StoreButton eyebrow="Get it on" store="Google Play" href={googlePlay} />
            <StoreButton eyebrow="Download on the" store="App Store" href={appStore} />
          </div>
        </div>

        <HeroVisual />
      </Container>
    </section>
  );
}
