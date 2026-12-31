// Automated colour-contrast check (WCAG 2.x) for the colour pairs the design actually uses.
// Brand tokens are read from src/styles/index.css so this can never drift from the real values.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "styles/index.css"), "utf8");
const token = (name: string) => {
  const match = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match) throw new Error(`token --color-${name} not found`);
  return match[1];
};

// Tailwind default palette colours used by the site (standard sRGB values).
const tw = {
  white: "#ffffff",
  "amber-50": "#fffbeb",
  "amber-100": "#fef3c7",
  "amber-900": "#78350f",
  "amber-950": "#451a03",
  "red-50": "#fef2f2",
  "red-600": "#dc2626",
  "red-800": "#991b1b",
  "green-50": "#f0fdf4",
  "green-800": "#166534",
  "violet-300": "#c4b5fd",
};

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
/** Colour `fg` at opacity `alpha` composited over opaque `bg`. */
const blend = (fg: string, bg: string, alpha: number) => {
  const [f, b] = [rgb(fg), rgb(bg)];
  return f.map((c, i) => Math.round(c * alpha + b[i] * (1 - alpha))) as [number, number, number];
};
const luminance = ([r, g, b]: [number, number, number]) => {
  const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const ratio = (fg: string, bg: string, alpha = 1) => {
  const [a, b] = [luminance(blend(fg, bg, alpha)), luminance(rgb(bg))].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
};

const ink = token("ink");
const muted = token("muted");
const primary = token("primary");
const primaryDark = token("primary-dark");
const navy = token("navy");
const surface = token("surface");
const tint = token("tint");
const violet = token("violet");
const violetTint = token("violet-tint");
const white = tw.white;

// [description, foreground, background, foreground opacity]
const TEXT_PAIRS: [string, string, string, number][] = [
  ["body text on white", ink, white, 1],
  ["nav link (ink/75) on white", ink, white, 0.75],
  ["legal body (ink/80) on surface", ink, surface, 0.8],
  ["muted text on white", muted, white, 1],
  ["muted text on surface", muted, surface, 1],
  ["muted text on tint", muted, tint, 1],
  ["primary on white", primary, white, 1],
  ["primary on tint (active nav, eyebrow)", primary, tint, 1],
  ["primary on surface", primary, surface, 1],
  ["primary-dark on white (hover)", primaryDark, white, 1],
  ["navy headings on white", navy, white, 1],
  ["navy headings on surface", navy, surface, 1],
  ["white on primary (buttons)", white, primary, 1],
  ["white on primary-dark (button hover)", white, primaryDark, 1],
  ["white on navy", white, navy, 1],
  ["white/70 on navy (footer + owners text)", white, navy, 0.7],
  ["white/60 on navy (footer small print)", white, navy, 0.6],
  ["violet-300 eyebrow on navy", tw["violet-300"], navy, 1],
  ["violet on violet-tint (owner badge)", violet, violetTint, 1],
  ["white/70 on primary-dark (store button label on hover)", white, primaryDark, 0.7],
  ["muted on white (form placeholder)", muted, white, 1],
  ["white/90 on primary (download eyebrow, note)", white, primary, 0.9],
  ["white/85 on primary (download description)", white, primary, 0.85],
  ["navy on tint (light button hover)", navy, tint, 1],
  ["draft banner text on amber-50", tw["amber-950"], tw["amber-50"], 1],
  ["placeholder mark text on amber-100", tw["amber-900"], tw["amber-100"], 1],
  ["form error text on white", tw["red-600"], white, 1],
  ["not-sent notice on red-50", tw["red-800"], tw["red-50"], 1],
  ["sent notice on green-50", tw["green-800"], tw["green-50"], 1],
  ["not-sent notice (amber-900) on amber-50", tw["amber-900"], tw["amber-50"], 1],
];

describe("colour contrast (WCAG AA: 4.5:1 for text)", () => {
  it.each(TEXT_PAIRS)("%s", (_name, fg, bg, alpha) => {
    expect(ratio(fg, bg, alpha)).toBeGreaterThanOrEqual(4.5);
  });

  it("focus rings are visible (3:1) on their surfaces", () => {
    expect(ratio(primary, white)).toBeGreaterThanOrEqual(3); // default ring on white
    expect(ratio(primary, surface)).toBeGreaterThanOrEqual(3);
    expect(ratio(white, navy)).toBeGreaterThanOrEqual(3); // .on-dark ring on navy
    expect(ratio(white, primary)).toBeGreaterThanOrEqual(3); // .on-dark ring on the blue download panel
  });

  it("the 'Coming soon' store button stays readable at its disabled 80% opacity", () => {
    // Whole button (navy, text white/70) is drawn at 80% over the page: white in the hero, blue in the download panel.
    for (const page of [white, primary, surface]) {
      const button = `#${blend(navy, page, 0.8).map((c) => c.toString(16).padStart(2, "0")).join("")}`;
      const text = `#${blend(white, page, 0.8).map((c) => c.toString(16).padStart(2, "0")).join("")}`;
      expect(ratio(text, button, 0.7), `over ${page}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("the reference calculation is right (black on white is 21:1)", () => {
    expect(ratio("#000000", "#ffffff")).toBeCloseTo(21, 0);
  });
});

// Binds the pairs above to the real components: any translucent text colour used in the source
// must be one that is verified above, so a later edit to a class cannot silently lower contrast.
describe("translucent text colours in the source", () => {
  const VERIFIED = new Set(["white/60", "white/70", "white/85", "white/90", "ink/75", "ink/80"]);
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? files(join(dir, e.name)) : /\.tsx$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : [],
    );

  it("only uses opacities that the contrast check covers", () => {
    const used = new Set<string>();
    for (const file of files(import.meta.dirname)) {
      for (const m of readFileSync(file, "utf8").matchAll(/(?:^|[\s"'`:])(?:placeholder:)?text-(white|ink|muted|navy|primary)\/(\d+)/g)) {
        used.add(`${m[1]}/${m[2]}`);
      }
    }
    expect(used.size).toBeGreaterThan(0);
    expect([...used].filter((u) => !VERIFIED.has(u))).toEqual([]);
  });
});
