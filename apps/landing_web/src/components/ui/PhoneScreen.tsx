import clsx from "clsx";

/**
 * A phone showing one of the REAL onboarding screens of the ZURUV app: same artwork,
 * same headline and subtitle (apps/mobile_app/lib/core/onboarding). No invented venues,
 * prices, ratings or statistics. Decorative: the parent exposes a single text label.
 * Positioned absolutely, so the parent must be `relative` and pass placement classes.
 */
export function PhoneScreen({
  image,
  title,
  text,
  className,
  lazy = false,
}: {
  image: string;
  title: string;
  text: string;
  className?: string;
  /** Lazy-load (for phones below the fold). */
  lazy?: boolean;
}) {
  return (
    <div
      className={clsx(
        "absolute overflow-hidden rounded-[2rem] border-[7px] border-navy bg-white shadow-phone",
        className,
      )}
    >
      <img
        src={image}
        alt=""
        width={484}
        height={740}
        loading={lazy ? "lazy" : undefined}
        decoding="async"
        className="aspect-[484/740] w-full object-cover"
      />
      <div className="px-3.5 pb-4 pt-3">
        <p className="text-[15px] font-extrabold leading-tight text-navy">{title}</p>
        <p className="mt-1.5 text-[11px] leading-snug text-muted">{text}</p>
        <div className="mt-3 rounded-lg bg-primary py-2 text-center text-[11px] font-bold text-white">
          Get Started
        </div>
      </div>
    </div>
  );
}
