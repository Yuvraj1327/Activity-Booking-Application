import { usePageMeta } from "@/hooks/usePageMeta";
import { Hero } from "@/components/sections/Hero";
import { Activities } from "@/components/sections/Activities";
import { Features } from "@/components/sections/Features";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { About } from "@/components/sections/About";
import { ForOwners } from "@/components/sections/ForOwners";
import { Download } from "@/components/sections/Download";
import { Contact } from "@/components/sections/Contact";

export default function HomePage() {
  usePageMeta("home");
  return (
    <>
      <Hero />
      <Activities />
      <Features />
      <HowItWorks />
      <About />
      <ForOwners />
      <Download />
      <Contact />
    </>
  );
}
