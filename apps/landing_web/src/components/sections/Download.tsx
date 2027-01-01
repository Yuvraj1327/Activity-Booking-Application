import { Smartphone } from "lucide-react";
import play from "@/assets/hero/play.webp";
import { DOWNLOAD_TARGET_ID, siteConfig } from "@/config/site";
import { sports } from "@/content/sports";
import { Container } from "@/components/ui/Container";
import { PhoneScreen } from "@/components/ui/PhoneScreen";
import { Reveal } from "@/components/ui/Reveal";
import { StoreButton } from "@/components/ui/StoreButton";

export function Download() {
  const { googlePlay, appStore } = siteConfig.storeLinks;
  const pending = !googlePlay || !appStore;

  return (
    <section id={DOWNLOAD_TARGET_ID} aria-labelledby="download-title" className="py-14 sm:py-24">
      <Container>
        <Reveal className="on-dark relative overflow-hidden rounded-3xl bg-primary text-white">
          {/* One soft circle behind the phone; no gradients. */}
          <div
            aria-hidden
            className="absolute -bottom-32 -right-20 size-[28rem] rounded-full bg-white/10 sm:size-[34rem] lg:right-0"
          />

          <div className="relative grid items-center gap-10 px-5 pt-10 sm:px-12 sm:pt-16 lg:grid-cols-[1.1fr_0.9fr] lg:gap-6 lg:px-16 lg:py-0">
            <div className="text-center lg:py-20 lg:text-left">
              <p className="text-sm font-semibold uppercase tracking-widest text-white/90">Get the app</p>
              <h2 id="download-title" className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
                Your Next Game Starts with ZURUV
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-base sm:mt-5 sm:text-lg leading-relaxed text-white/85 lg:mx-0">
                Discover sports venues, explore activities and book your next game with ease. Download ZURUV and
                get started.
              </p>

              <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
                <StoreButton eyebrow="Get it on" store="Google Play" href={googlePlay} />
                <StoreButton eyebrow="Download on the" store="App Store" href={appStore} />
              </div>

              <ul
                aria-label="Supported platforms"
                className="mt-6 flex flex-wrap items-center justify-center gap-2 lg:justify-start"
              >
                {["Android", "iOS"].map((platform) => (
                  <li
                    key={platform}
                    className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-semibold"
                  >
                    <Smartphone aria-hidden className="size-4" />
                    {platform}
                  </li>
                ))}
              </ul>

              {pending && (
                <p className="mt-5 text-sm text-white/90">
                  Store links will go live here once the app is published.
                </p>
              )}
            </div>

            {/* Real onboarding screen from the app, cropped by the panel edge */}
            <div
              role="img"
              aria-label="The ZURUV app: Play, book and repeat."
              className="relative mx-auto h-[330px] w-full max-w-sm sm:h-[380px] lg:h-[440px] lg:self-end"
            >
              <PhoneScreen
                image={play}
                title="Play, book and repeat"
                text="Your one-stop app for all sports activities."
                lazy
                className="left-1/2 top-0 w-[220px] -translate-x-1/2 rotate-3 sm:w-[250px] lg:top-10"
              />
              <div className="absolute bottom-4 left-0 z-10 hidden items-center gap-1 rounded-2xl bg-white p-2 shadow-phone sm:flex lg:bottom-8">
                {sports.slice(0, 4).map((sport) => (
                  <img key={sport.name} src={sport.icon} alt="" width={36} height={36} loading="lazy" decoding="async" className="size-9" />
                ))}
              </div>
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
