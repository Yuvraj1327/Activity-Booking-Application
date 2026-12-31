/**
 * DRAFT legal content. NOT approved and NOT legal advice.
 *
 * No approved ZURUV privacy policy or terms exist in this repository: the mobile app itself shows
 * "pending legal review" until the final text is published in the admin console (CMS slugs
 * `privacy`, `terms-customer`, `terms-owner`). Replace this file's text with the approved documents.
 *
 * Rules followed here:
 *  - Facts are limited to what the app/README verifiably does (services used, what location is for).
 *  - Everything that is a legal or business commitment (company details, retention periods, refund and
 *    cancellation rules, liability, governing law, contact points) is a `[[PLACEHOLDER]]`.
 *    `[[...]]` is rendered as a highlighted marker by the legal page.
 */

/**
 * Set to `true` ONLY after the placeholders below are replaced with approved text. While `false`:
 * the pages show the "Draft: not yet approved" notice and are marked `noindex`, and they are left
 * out of the sitemap. A test fails if this is `true` while any `[[placeholder]]` remains.
 */
export const LEGAL_APPROVED = false;

export type LegalSection = {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
};

export type LegalDocument = {
  title: string;
  lead: string;
  updated: string;
  sections: LegalSection[];
};

export const privacyPolicy: LegalDocument = {
  title: "Privacy Policy",
  lead: "This page explains, in outline, what information the ZURUV app and website handle and why.",
  updated: "[[Date: set when this policy is approved]]",
  sections: [
    {
      heading: "Who we are",
      paragraphs: [
        "ZURUV is a sports venue discovery and booking platform for players and venue owners.",
        "[[Legal entity name, registered address and data-controller details: to be supplied by ZURUV]]",
      ],
    },
    {
      heading: "Information we handle",
      paragraphs: ["Depending on how you use ZURUV, the app handles the following kinds of information:"],
      bullets: [
        "Account information, such as your name, email address and whether you registered as a player or a venue owner. [[Confirm the exact list, including phone number and profile photo]]",
        "Venue owners' business details and the listing information they publish (venue description, photos, pricing, contact details, location).",
        "Booking information, such as the venue, court, date and time slot, the booking status and its history.",
        "Payment information. Payments are processed by Razorpay. [[Confirm exactly which payment details ZURUV itself receives or stores]]",
        "Location. The app uses your location only to show venues near you, and only if you allow it. Photos are accessed only when you pick a picture.",
        "Notification tokens used to send you push notifications, and the details of messages you send to support.",
      ],
    },
    {
      heading: "Why we use it",
      bullets: [
        "To create and secure your account and sign you in.",
        "To show venues, check availability and confirm bookings.",
        "To take payments and keep a record of bookings and payments.",
        "To let venue owners see and manage the bookings made at their venues.",
        "To send booking notifications by push notification and email, and to answer support requests.",
        "[[Any other purposes: to be confirmed]]",
      ],
    },
    {
      heading: "Services that process information for us",
      paragraphs: [
        "ZURUV uses third-party services to run the platform. [[Legal to confirm the final list and add each provider's role and location]]",
      ],
      bullets: [
        "Supabase: database, sign-in and file storage.",
        "Razorpay: online payments.",
        "Firebase Cloud Messaging: push notifications.",
        "Resend: email delivery.",
        "Google Maps and Places: maps and address search.",
      ],
    },
    {
      heading: "Sharing",
      paragraphs: [
        "A venue owner can see the details of customers who book their venue, as needed to run the booking. [[Confirm what exactly is shared and any limits]]",
        "[[Any other sharing, such as legal requests or business transfers: to be confirmed]]",
      ],
    },
    {
      heading: "How long we keep information",
      paragraphs: ["[[Retention periods: to be decided and stated by ZURUV]]"],
    },
    {
      heading: "Your choices and rights",
      paragraphs: [
        "You can change location permission in your phone's settings and manage notification preferences in the app.",
        "[[Rights to access, correct and delete your data, how to make a request, and the applicable data-protection law: to be completed by ZURUV and its legal adviser]]",
      ],
    },
    {
      heading: "Children",
      paragraphs: ["[[Minimum age and any rules for under-age users: to be decided]]"],
    },
    {
      heading: "Changes to this policy",
      paragraphs: ["[[How changes are announced: to be decided]]"],
    },
    {
      heading: "Contact",
      paragraphs: ["[[Privacy contact email and postal address: to be supplied by ZURUV]]"],
    },
  ],
};

export const termsAndConditions: LegalDocument = {
  title: "Terms & Conditions",
  lead: "These terms are intended to cover use of the ZURUV app and website by players and by venue owners.",
  updated: "[[Date: set when these terms are approved]]",
  sections: [
    {
      heading: "About ZURUV",
      paragraphs: [
        "ZURUV is a platform where players discover sports venues and book time slots, and where venue owners list and manage their venues and bookings.",
        "[[Legal entity name and registered address: to be supplied by ZURUV]]",
      ],
    },
    {
      heading: "Accepting these terms",
      paragraphs: [
        "By creating an account or using ZURUV you agree to these terms. [[Final wording on acceptance and eligibility: to be completed]]",
      ],
    },
    {
      heading: "Accounts",
      paragraphs: [
        "You register either as a player or as a venue owner. You are responsible for keeping your sign-in details secure and for the information you provide.",
        "[[Rules on suspension and termination of accounts: to be completed]]",
      ],
    },
    {
      heading: "Bookings and payments",
      paragraphs: [
        "A player books a court, date and time slot at a venue. A booking is confirmed once the payment has been verified. Payments are made online through Razorpay.",
        "[[Fees, taxes and any platform charges: to be stated by ZURUV]]",
        "[[Cancellation and refund policy: pending a business decision. Do not publish until approved]]",
      ],
    },
    {
      heading: "Checking in with a QR code",
      paragraphs: [
        "A confirmed booking has a QR code that the venue owner scans to check the player in. [[Rules for when and how often a code can be used: to be confirmed]]",
      ],
    },
    {
      heading: "For venue owners",
      bullets: [
        "Owners are responsible for the accuracy of their venue information, pricing and availability.",
        "[[Commission, payouts, identity checks and any venue approval process: to be stated by ZURUV once decided]]",
        "[[Owner cancellation rules and any penalties: to be decided]]",
      ],
    },
    {
      heading: "Reviews",
      paragraphs: ["[[Rules for ratings and reviews and for owner replies: to be completed]]"],
    },
    {
      heading: "Acceptable use",
      paragraphs: ["[[List of prohibited conduct: to be completed]]"],
    },
    {
      heading: "Liability",
      paragraphs: ["[[Limitation of liability and disclaimers: to be written by ZURUV's legal adviser]]"],
    },
    {
      heading: "Governing law and disputes",
      paragraphs: ["[[Governing law, jurisdiction and dispute process: to be supplied]]"],
    },
    {
      heading: "Changes to these terms",
      paragraphs: ["[[How changes are announced: to be decided]]"],
    },
    {
      heading: "Contact",
      paragraphs: ["[[Support contact email and postal address: to be supplied by ZURUV]]"],
    },
  ],
};
