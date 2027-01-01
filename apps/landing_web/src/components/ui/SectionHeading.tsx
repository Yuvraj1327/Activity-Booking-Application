import clsx from "clsx";

type Props = {
  eyebrow: string;
  title: string;
  description?: string;
  id?: string;
  align?: "center" | "left";
  /** "inverse" is for dark (navy) sections. */
  tone?: "default" | "inverse";
};

export function SectionHeading({ eyebrow, title, description, id, align = "center", tone = "default" }: Props) {
  const inverse = tone === "inverse";
  return (
    <div className={clsx("max-w-2xl", align === "center" ? "mx-auto text-center" : "text-left")}>
      <p
        className={clsx(
          "text-sm font-semibold uppercase tracking-widest",
          inverse ? "text-violet-300" : "text-primary",
        )}
      >
        {eyebrow}
      </p>
      <h2
        id={id}
        className={clsx(
          "mt-3 text-balance text-[1.75rem] leading-tight font-extrabold sm:leading-tight tracking-tight sm:text-4xl",
          inverse ? "text-white" : "text-navy",
        )}
      >
        {title}
      </h2>
      {description && (
        <p className={clsx("mt-3 text-base leading-relaxed sm:mt-4 sm:text-lg", inverse ? "text-white/70" : "text-muted")}>
          {description}
        </p>
      )}
    </div>
  );
}
