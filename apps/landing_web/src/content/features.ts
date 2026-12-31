import { CalendarCheck, CreditCard, LayoutDashboard, MapPin, QrCode, Trophy } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type Feature = {
  title: string;
  description: string;
  icon: LucideIcon;
  /** Venue-owner features use the violet accent, mirroring the app's owner role. */
  audience: "player" | "owner";
  /** Show the real sport icons inside this card. */
  showSports?: boolean;
};

/**
 * Only features that exist in the ZURUV app (see README "How the app is used"):
 *  - search/filters/map: customer Home + Explore
 *  - court, date and slot with live availability and a server-quoted price
 *  - Razorpay checkout, booking confirmed only after the server verifies the payment
 *  - booking QR, scanned by the owner (single use, time-window limited)
 *  - owner dashboard: venues, courts, hours, incoming bookings, QR scan check-in
 */
export const features: Feature[] = [
  {
    title: "Discover Sports Venues",
    description:
      "Search by name, sport, city, price and rating, or browse the map to find venues near you.",
    icon: MapPin,
    audience: "player",
  },
  {
    title: "Explore Sports and Activities",
    description: "Courts, turfs, gyms, pools and more, from badminton and cricket to yoga and swimming.",
    icon: Trophy,
    audience: "player",
    showSports: true,
  },
  {
    title: "Easy Venue Booking",
    description:
      "Pick a court, a date and a time slot with live availability, and see the exact price before you pay.",
    icon: CalendarCheck,
    audience: "player",
  },
  {
    title: "Online Payments",
    description:
      "Pay securely online with Razorpay. Your booking is confirmed only after the payment is verified.",
    icon: CreditCard,
    audience: "player",
  },
  {
    title: "QR-Based Check-In",
    description:
      "Show your booking QR code at the venue and the owner scans it to check you in. Each code works once.",
    icon: QrCode,
    audience: "player",
  },
  {
    title: "Venue Owner Booking Management",
    description:
      "Owners list their venues, set courts and hours, follow incoming bookings and check customers in by scanning QR codes.",
    icon: LayoutDashboard,
    audience: "owner",
  },
];
