import { ShieldCheck, Store, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export const about = {
  heading: "Making Every Game Easier to Play",
  intro:
    "ZURUV helps people discover sports venues, explore activities and book their next game through a simple digital experience.",
  mission:
    "We aim to make finding and booking sports facilities easier for players while helping venue owners manage their bookings.",
};

export type Value = { title: string; description: string; icon: LucideIcon };

/** Each point is backed by the app: live availability, owner tools, one booking per slot (database constraint). */
export const values: Value[] = [
  {
    title: "Simple for players",
    description: "Find a venue, see what is open and book it, all in one app.",
    icon: Users,
  },
  {
    title: "Practical for venue owners",
    description: "Listings, bookings and check-ins managed in the same place.",
    icon: Store,
  },
  {
    title: "Reliable bookings",
    description: "Each slot can only be booked once, so the slot you book is yours.",
    icon: ShieldCheck,
  },
];
