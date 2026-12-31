import clsx from "clsx";
import { CalendarCheck, QrCode, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import discover from "@/assets/hero/discover.webp";
import book from "@/assets/hero/book.webp";
import { sports } from "@/content/sports";
import { PhoneScreen } from "@/components/ui/PhoneScreen";

function Chip({
  icon: Icon,
  title,
  text,
  className,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "absolute z-20 flex items-center gap-3 rounded-2xl border border-line bg-white py-2.5 pl-2.5 pr-4 shadow-card",
        className,
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-tint text-primary">
        <Icon aria-hidden className="size-[18px]" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-[13px] font-bold text-navy">{title}</span>
        <span className="text-[11px] text-muted">{text}</span>
      </span>
    </div>
  );
}

export function HeroVisual() {
  return (
    <div
      role="img"
      aria-label="The ZURUV app: discover venues near you, then pick a time slot and book."
      className="relative mx-auto h-[560px] w-full max-w-[460px] sm:h-[610px]"
    >
      {/* Soft brand-tinted backdrop */}
      <div aria-hidden className="absolute inset-x-4 bottom-8 top-10 rounded-[3rem] bg-tint" />

      <PhoneScreen
        image={discover}
        title="Discover venues near you"
        text="Browse courts, turfs, gyms, pools and more in your city."
        className="left-0 top-12 w-[200px] -rotate-6 sm:w-[228px]"
      />
      <PhoneScreen
        image={book}
        title="Book in a few taps"
        text="Check live availability, pick a time and pay securely."
        className="right-0 top-2 z-10 w-[216px] rotate-3 sm:w-[246px]"
      />

      <Chip
        icon={CalendarCheck}
        title="Live availability"
        text="Pick a free slot"
        className="left-0 top-0 sm:-left-2"
      />
      <Chip
        icon={ShieldCheck}
        title="Verified payments"
        text="Confirmed after payment"
        className="right-0 top-[270px] sm:-right-3"
      />
      <Chip
        icon={QrCode}
        title="QR check-in"
        text="Scan at the venue"
        className="bottom-[76px] right-2 sm:right-4"
      />

      {/* Real sport icons from the app */}
      <div className="absolute bottom-0 left-0 z-20 flex items-center gap-1 rounded-2xl border border-line bg-white p-2 shadow-card sm:-left-2">
        {sports.slice(0, 5).map((sport) => (
          <img key={sport.name} src={sport.icon} alt="" width={36} height={36} className="size-9" />
        ))}
      </div>
    </div>
  );
}
