import { siteConfig } from "@/config/site";
import { Container } from "@/components/ui/Container";
import { StoreButton } from "@/components/ui/StoreButton";
import { Photo } from "@/components/ui/Photo";
import { heroPhotos } from "@/content/photos";

export function Hero() {
  const { googlePlay, appStore } = siteConfig.storeLinks;

  return (
    <section id="home" aria-labelledby="hero-title" className="on-dark relative overflow-hidden bg-navy text-white">
      {/* Single soft brand glow behind the headline; deliberately subtle. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 -left-40 size-[36rem] rounded-full bg-violet/30 blur-3xl"
      />

      <Container className="relative grid items-center gap-10 py-10 sm:gap-12 sm:py-16 lg:grid-cols-[1fr_1.05fr] lg:py-20">
        <div className="text-center lg:text-left">
          <p className="inline-flex items-center rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-sm font-semibold text-white">
            {siteConfig.tagline}
          </p>

          <h1
            id="hero-title"
            className="mt-5 text-balance text-[2rem] font-extrabold min-[400px]:text-4xl sm:mt-6 leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl"
          >
            Discover Sports. Book Your Game. <span className="text-violet-300">Play More.</span>
          </h1>

          <p className="mx-auto mt-4 max-w-xl text-base sm:mt-6 sm:text-lg leading-relaxed text-white/85 lg:mx-0">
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

        <div className="mx-auto grid w-full max-w-xl grid-cols-2 gap-3 sm:grid-cols-[1.35fr_1fr]">
          <div className="col-span-2 overflow-hidden rounded-3xl sm:col-span-1 sm:row-span-2">
            <Photo
              src={heroPhotos.main.src}
              srcSet={heroPhotos.main.srcSet}
              sizes="(min-width: 1024px) 330px, (min-width: 640px) 320px, 100vw"
              alt={heroPhotos.main.alt}
              width={960}
              height={1080}
              loading="eager"
              fetchPriority="high"
              className="aspect-[4/3] h-full w-full object-[50%_30%] sm:aspect-[8/9]"
            />
          </div>
          {heroPhotos.side.map((photo) => (
            <figure key={photo.label} className="relative overflow-hidden rounded-2xl">
              <Photo
                src={photo.src}
                alt={photo.alt}
                width={560}
                height={360}
                loading="eager"
                className="aspect-[4/3] h-full w-full"
              />
              <figcaption className="absolute bottom-2 left-2 rounded-full bg-navy/85 px-3 py-1 text-xs font-bold text-white">
                {photo.label}
              </figcaption>
            </figure>
          ))}
        </div>
      </Container>
    </section>
  );
}
