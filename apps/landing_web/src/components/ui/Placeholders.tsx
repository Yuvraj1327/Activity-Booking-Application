import { Fragment } from "react";

/**
 * Renders text containing `[[placeholder]]` markers, turning each marker into a visibly
 * highlighted "[placeholder]" so unfinished legal content can never be mistaken for final text.
 */
export function Placeholders({ text }: { text: string }) {
  const parts = text.split(/\[\[(.+?)\]\]/g);
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <mark key={index} className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-900">
            [{part}]
          </mark>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  );
}
