import { Smartphone } from "lucide-react";

type Props = {
  /** Small line above the store name, e.g. "Get it on". */
  eyebrow: string;
  store: string;
  /** Verified store URL from config/site.ts, or null if not published yet. */
  href: string | null;
};

const base =
  "inline-flex h-14 w-full max-w-72 items-center justify-center sm:w-auto sm:min-w-[11.5rem] sm:justify-start gap-3 rounded-xl bg-navy px-5 ring-1 ring-white/25 text-left text-white";

/**
 * Store download button. These are plain ZURUV-styled buttons, NOT the official store
 * badges (official badge artwork must come from Google / Apple's brand pages).
 * With no verified URL it renders a disabled "Coming soon" button that links nowhere.
 */
export function StoreButton({ eyebrow, store, href }: Props) {
  const content = (
    <>
      <Smartphone aria-hidden className="size-6 shrink-0" />
      <span className="flex flex-col leading-tight">
        <span className="text-[11px] font-medium text-white/70">{href ? eyebrow : "Coming soon on"}</span>
        <span className="text-base font-semibold">{store}</span>
      </span>
    </>
  );

  if (!href) {
    return (
      <button type="button" disabled className={`${base} cursor-not-allowed opacity-80`}>
        {content}
      </button>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`${base} transition duration-200 hover:-translate-y-0.5 hover:bg-primary-dark motion-reduce:transition-none motion-reduce:hover:translate-y-0`}
    >
      {content}
    </a>
  );
}
