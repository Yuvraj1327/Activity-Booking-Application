import { activities } from "@/content/photos";
import { Container } from "@/components/ui/Container";
import { Photo } from "@/components/ui/Photo";
import { SectionHeading } from "@/components/ui/SectionHeading";

export function Activities() {
  return (
    <section aria-labelledby="activities-title" className="py-14 sm:py-20">
      <Container>
        <SectionHeading
          id="activities-title"
          eyebrow="Activities"
          title="Explore activities on ZURUV"
          description="From courts and turfs to gyms and pools."
        />

        <ul className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {activities.map((activity) => (
            <li key={activity.name} className="group relative overflow-hidden rounded-2xl shadow-card">
              <Photo
                src={activity.src}
                alt={activity.alt}
                width={480}
                height={600}
                className="aspect-[4/5] w-full transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
              />
              <h3 className="absolute inset-x-0 bottom-0 bg-linear-to-t from-navy via-navy/80 to-transparent px-3 pb-3 pt-10 text-center font-bold text-white">
                {activity.name}
              </h3>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
