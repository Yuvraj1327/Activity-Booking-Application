// Repository hygiene checks that need the file system: unused/broken assets, env documentation, secrets.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const walk = (dir: string, out: string[] = []): string[] => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
};

const src = walk(join(root, "src"));
const sourceFiles = src.filter((f) => /\.(ts|tsx|css)$/.test(f) && !/\.test\./.test(f));
const read = (f: string) => readFileSync(f, "utf8");

describe("assets", () => {
  it("has no unused image in src/assets", () => {
    const code = sourceFiles.map(read).join("\n");
    const unused = src.filter((f) => f.includes("/assets/") && !code.includes(basename(f))).map((f) => relative(root, f));
    expect(unused).toEqual([]);
  });

  it("every file referenced from public/ exists", () => {
    const sources = [read(join(root, "index.html")), ...sourceFiles.map(read)].join("\n");
    const referenced = new Set<string>();
    for (const match of sources.matchAll(/["'(](\/(?:favicon|icon-192|apple-touch-icon|og-image)[^"')\s]*)/g)) referenced.add(match[1]);
    expect(referenced.size).toBeGreaterThan(3);
    for (const path of referenced) {
      expect(existsSync(join(root, "public", path)), `public${path} is referenced but missing`).toBe(true);
    }
  });

  it("keeps every image reasonably small", () => {
    for (const file of src.filter((f) => f.includes("/assets/"))) {
      expect(statSync(file).size, relative(root, file)).toBeLessThan(80_000);
    }
    expect(statSync(join(root, "public/og-image.jpg")).size).toBeLessThan(300_000);
  });
});

describe("environment variables", () => {
  const documented = new Set(Array.from(read(join(root, ".env.example")).matchAll(/^(VITE_[A-Z_]+)=/gm), (m) => m[1]));
  const used = new Set(
    sourceFiles.flatMap((f) => Array.from(read(f).matchAll(/\b(?:import\.meta\.)?env\.([A-Za-z_]+)/g), (m) => m[1])),
  );

  it("documents every variable the code reads, and reads every documented one", () => {
    expect([...used].sort()).toEqual([...documented].sort());
  });

  it("only reads VITE_-prefixed (public) variables", () => {
    for (const name of used) expect(name.startsWith("VITE_"), name).toBe(true);
  });

  it("ships no filled-in .env file or secret-looking values", () => {
    for (const value of read(join(root, ".env.example")).matchAll(/^VITE_[A-Z_]+=(.*)$/gm)) expect(value[1].trim()).toBe("");
    const secretLike = /(secret|api[_-]?key|password|private[_-]?key|bearer)\s*[:=]\s*["'][^"']{6,}/i;
    for (const file of [...sourceFiles, join(root, "index.html")]) expect(read(file), relative(root, file)).not.toMatch(secretLike);
  });
});

describe("dependencies", () => {
  const pkg = JSON.parse(read(join(root, "package.json"))) as { dependencies: Record<string, string> };

  it("keeps the runtime dependency list small and every entry used", () => {
    const code = sourceFiles.map(read).join("\n");
    const names = Object.keys(pkg.dependencies);
    expect(names.length).toBeLessThanOrEqual(7);
    for (const name of names) expect(code, `${name} is a dependency but never imported`).toContain(name);
  });

  it("loads no third-party scripts, styles or fonts from other origins", () => {
    const html = read(join(root, "index.html"));
    expect(html).not.toMatch(/<(script|link)[^>]+(src|href)=["']https?:\/\//);
    expect(sourceFiles.map(read).join("\n")).not.toMatch(/@import\s+url\(["']?https?:/);
  });
});
