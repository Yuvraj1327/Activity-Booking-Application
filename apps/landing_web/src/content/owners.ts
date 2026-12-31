import { ClipboardList, FileText, Layers, ScanLine, Store } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export const ownersCopy = {
  eyebrow: "For venue owners",
  heading: "Bring Your Sports Venue Online with ZURUV",
  description:
    "Manage your venue, activities and bookings through ZURUV. Give customers an easier way to discover and book your sports facilities.",
  /** Shown under the CTA while it scrolls to the download buttons. Owners register inside the app. */
  ctaHint: "Venue owners sign up inside the ZURUV app.",
};

export type Capability = { title: string; description: string; icon: LucideIcon };

/**
 * Verified in the owner side of the app: venue form (photos, amenities, pricing, contact, address
 * search), courts with slot length and price, weekly hours / special dates / blocked times,
 * incoming bookings (Upcoming / Past / Cancelled), booking detail with customer and status history,
 * and QR scan check-in. Earnings, payouts, approvals and KYC are deliberately NOT mentioned.
 */
export const capabilities: Capability[] = [
  {
    title: "Manage venue information",
    description: "Add photos, amenities, pricing and contact details, and search your address to set the location.",
    icon: Store,
  },
  {
    title: "Manage sports and activities",
    description: "Choose the sports you offer, set up courts with their own slot length and price, and control your hours.",
    icon: Layers,
  },
  {
    title: "Receive and manage bookings",
    description: "Follow incoming bookings in Upcoming, Past and Cancelled views.",
    icon: ClipboardList,
  },
  {
    title: "View booking details",
    description: "Open any booking to see the customer's details and its status history.",
    icon: FileText,
  },
  {
    title: "Scan QR codes for check-in",
    description: "Scan a customer's booking QR code in the app to check them in at your venue.",
    icon: ScanLine,
  },
];
