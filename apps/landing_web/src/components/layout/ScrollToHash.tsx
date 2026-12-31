import { useEffect, useRef } from "react";
import { useLocation } from "react-router";

/**
 * Makes `/#section` links work from any page and keeps scroll position sensible:
 *  - hash link: scroll to that section (smooth, via the global CSS scroll-behavior)
 *  - new page without a hash: jump to the top
 * `location.key` changes on every navigation, so clicking the same link twice still scrolls.
 * The very first render without a hash is left alone so browser scroll restoration works.
 */
export function ScrollToHash() {
  const { pathname, hash, key } = useLocation();
  const previousPath = useRef<string | null>(null);

  useEffect(() => {
    const first = previousPath.current === null;
    const pageChanged = !first && previousPath.current !== pathname;
    previousPath.current = pathname;

    if (hash) {
      // Arriving from another page: start at the top, then scroll to the section.
      if (pageChanged) window.scrollTo({ top: 0, behavior: "instant" });
      const target = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (target) {
        target.scrollIntoView();
        return;
      }
    }
    if (first) return;
    if (pageChanged) window.scrollTo({ top: 0, behavior: "instant" });
    else if (!hash) window.scrollTo({ top: 0 });
  }, [pathname, hash, key]);

  return null;
}
