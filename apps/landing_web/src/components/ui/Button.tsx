import clsx from "clsx";
import type { ComponentPropsWithoutRef } from "react";
import { Link } from "react-router";
import type { To } from "react-router";

type Props = ComponentPropsWithoutRef<"a"> & {
  /** "light" is a white button for dark sections. */
  variant?: "primary" | "secondary" | "light";
  size?: "md" | "lg";
  /** In-app destination (router link). Use this instead of `href` for pages and homepage sections. */
  to?: To;
};

/** Link styled as a button. Pass `to` for in-app navigation or `href` for an external URL. */
export function ButtonLink({ variant = "primary", size = "md", className, to, ...props }: Props) {
  const classes = clsx(
    "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors duration-200",
    size === "md" ? "h-11 px-5 text-sm" : "h-12 px-7 text-base",
    variant === "primary" && "bg-primary text-white shadow-sm hover:bg-primary-dark",
    variant === "secondary" && "border border-line bg-white text-ink hover:border-primary hover:text-primary",
    variant === "light" && "bg-white text-navy shadow-sm hover:bg-tint",
    className,
  );
  if (to !== undefined) return <Link to={to} className={classes} {...props} />;
  return <a className={classes} {...props} />;
}
