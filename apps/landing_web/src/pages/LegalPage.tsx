import { ArrowLeft, TriangleAlert } from "lucide-react";
import { Link } from "react-router";
import type { LegalDocument } from "@/content/legal";
import { usePageMeta } from "@/hooks/usePageMeta";
import type { PageKey } from "@/seo/meta";
import { Container } from "@/components/ui/Container";
import { Placeholders } from "@/components/ui/Placeholders";

type Props = {
  page: Extract<PageKey, "privacy" | "terms">;
  document: LegalDocument;
  /** The other legal page, linked at the bottom. */
  other: { to: string; label: string };
};

/** Shared layout for the Privacy Policy and Terms & Conditions pages. */
export function LegalPage({ page, document, other }: Props) {
  usePageMeta(page);

  return (
    <div className="bg-surface">
      <Container className="max-w-3xl py-12 sm:py-16">
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-full text-sm font-semibold text-primary hover:text-primary-dark"
        >
          <ArrowLeft aria-hidden className="size-4" />
          Back to home
        </Link>

        <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-navy sm:text-5xl">{document.title}</h1>
        <p className="mt-4 text-lg leading-relaxed text-muted">{document.lead}</p>
        <p className="mt-2 text-sm text-muted">
          Last updated: <Placeholders text={document.updated} />
        </p>

        <div
          role="note"
          className="mt-8 flex gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950"
        >
          <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-amber-700" />
          <p>
            <strong>Draft: not yet approved.</strong> This content has not been reviewed or approved by ZURUV or
            a legal adviser, and it is not legally binding. Highlighted items are placeholders for information
            that has not been supplied yet. It must be reviewed and approved before public launch.
          </p>
        </div>

        <div className="mt-10 space-y-10">
          {document.sections.map((section, index) => (
            <section key={section.heading} aria-labelledby={`legal-${index}`}>
              <h2 id={`legal-${index}`} className="text-xl font-bold text-navy">
                {index + 1}. {section.heading}
              </h2>
              {section.paragraphs?.map((paragraph) => (
                <p key={paragraph} className="mt-3 leading-relaxed text-ink/80">
                  <Placeholders text={paragraph} />
                </p>
              ))}
              {section.bullets && (
                <ul className="mt-3 list-disc space-y-2 pl-6 leading-relaxed text-ink/80 marker:text-primary">
                  {section.bullets.map((bullet) => (
                    <li key={bullet}>
                      <Placeholders text={bullet} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        <p className="mt-14 border-t border-line pt-6 text-sm text-muted">
          Also see our{" "}
          <Link to={other.to} className="font-semibold text-primary hover:underline">
            {other.label}
          </Link>
          .
        </p>
      </Container>
    </div>
  );
}
