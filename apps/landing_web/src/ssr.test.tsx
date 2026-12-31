import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { MemoryRouter, StaticRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { AppRoutes } from "@/App";
import { ErrorBoundary } from "@/components/layout/ErrorBoundary";

const PATHS = ["/", "/privacy", "/terms", "/something-else"];

// React 19 reports hydration mismatches and render warnings through console.error / console.warn.
const spyConsole = () => ({
  error: vi.spyOn(console, "error").mockImplementation(() => {}),
  warn: vi.spyOn(console, "warn").mockImplementation(() => {}),
});

afterEach(() => vi.restoreAllMocks());

describe("prerendering (what search engines and link previews see)", () => {
  it.each(PATHS)("%s renders to static HTML without warnings", (path) => {
    const spies = spyConsole();
    const html = renderToString(
      <StaticRouter location={path}>
        <AppRoutes />
      </StaticRouter>,
    );
    expect(html).toContain("<h1");
    expect(html).toContain("<footer");
    expect(spies.error).not.toHaveBeenCalled();
    expect(spies.warn).not.toHaveBeenCalled();
  });

  it("the homepage HTML contains all sections' content with no JavaScript", () => {
    const html = renderToString(
      <StaticRouter location="/">
        <AppRoutes />
      </StaticRouter>,
    );
    for (const text of [
      "Discover Sports. Book Your Game.",
      "Everything you need to play more",
      "From search to game day in four steps",
      "Making Every Game Easier to Play",
      "Bring Your Sports Venue Online with ZURUV",
      "Your Next Game Starts with ZURUV",
      "Get in Touch",
    ]) {
      expect(html, text).toContain(text);
    }
    // Scroll-reveal must not hide anything in the prerendered HTML.
    expect(html).not.toContain("data-reveal");
    expect(html).not.toContain("opacity-0");
  });

  it("has exactly one h1 per page and no skipped heading levels on the homepage", () => {
    for (const path of PATHS) {
      const html = renderToString(
        <StaticRouter location={path}>
          <AppRoutes />
        </StaticRouter>,
      );
      expect(html.match(/<h1[ >]/g)?.length, path).toBe(1);
    }
    const home = renderToString(
      <StaticRouter location="/">
        <AppRoutes />
      </StaticRouter>,
    );
    const levels = Array.from(home.matchAll(/<h([1-6])[ >]/g), (m) => Number(m[1]));
    for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], `h${levels[i - 1]} -> h${levels[i]}`).toBeLessThanOrEqual(1);
  });
});

describe("hydration", () => {
  it.each(PATHS)("%s hydrates the prerendered HTML without mismatches", async (path) => {
    const html = renderToString(
      <StaticRouter location={path}>
        <AppRoutes />
      </StaticRouter>,
    );
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);

    const spies = spyConsole();
    const onRecoverableError = vi.fn();
    await act(async () => {
      hydrateRoot(
        container,
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>,
        { onRecoverableError },
      );
    });

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(spies.error).not.toHaveBeenCalled();
    expect(spies.warn).not.toHaveBeenCalled();
    container.remove();
  });
});

describe("client rendering is free of console errors and warnings", () => {
  it.each(PATHS)("%s", (path) => {
    const spies = spyConsole();
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(spies.error).not.toHaveBeenCalled();
    expect(spies.warn).not.toHaveBeenCalled();
  });
});

describe("error boundary", () => {
  it("shows a recovery screen instead of a blank page when rendering throws", () => {
    const spies = spyConsole();
    const Boom = () => {
      throw new Error("boom");
    };
    const { getByRole } = render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(getByRole("heading", { name: "Something went wrong" })).toBeTruthy();
    expect(getByRole("button", { name: "Reload page" })).toBeTruthy();
    expect(spies.error).toHaveBeenCalled(); // React's own report plus ours: expected here
  });
});
