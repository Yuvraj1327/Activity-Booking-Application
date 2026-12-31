import { CalendarClock, CreditCard, QrCode, Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type Step = { title: string; description: string; icon: LucideIcon };

/** The customer flow in the app: Home/Explore, venue + court + slot, Razorpay checkout, booking QR. */
export const steps: Step[] = [
  {
    title: "Discover",
    description: "Find nearby sports venues and explore the sports and activities available.",
    icon: Search,
  },
  {
    title: "Choose",
    description: "Select your preferred venue, sport and an available time slot.",
    icon: CalendarClock,
  },
  {
    title: "Book & Pay",
    description: "Complete your booking and make the online payment.",
    icon: CreditCard,
  },
  {
    title: "Play",
    description: "Visit the venue and show your booking QR code to check in.",
    icon: QrCode,
  },
];
