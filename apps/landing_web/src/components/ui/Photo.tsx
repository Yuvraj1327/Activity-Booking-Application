import clsx from "clsx";
import type { ComponentPropsWithoutRef } from "react";

type Props = ComponentPropsWithoutRef<"img"> & { alt: string; width: number; height: number };

/**
 * A photograph that fills its box (`object-cover`). The tinted background stays visible while it
 * loads, and a file that fails to load is hidden instead of showing a broken-image icon.
 * Lazy by default: pass `loading="eager"` above the fold.
 */
export function Photo({ className, alt, ...props }: Props) {
  return (
    <img
      loading="lazy"
      decoding="async"
      alt={alt}
      onError={(event) => {
        event.currentTarget.style.visibility = "hidden";
      }}
      className={clsx("bg-navy/10 object-cover", className)}
      {...props}
    />
  );
}
