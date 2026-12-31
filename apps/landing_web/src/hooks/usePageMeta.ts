import { useEffect } from "react";
import { siteConfig } from "@/config/site";
import { applyPageMeta } from "@/seo/apply";
import { pages } from "@/seo/meta";
import type { PageKey } from "@/seo/meta";

/** Sets the title and SEO tags for the page being shown (see src/seo/meta.ts for the content). */
export function usePageMeta(key: PageKey) {
  useEffect(() => {
    applyPageMeta(pages[key], { siteUrl: siteConfig.siteUrl });
  }, [key]);
}
