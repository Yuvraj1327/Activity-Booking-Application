import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { Reveal } from "./Reveal";

type Callback = (entries: { isIntersecting: boolean }[]) => void;

/** Installs a controllable IntersectionObserver and returns a way to fire it. */
function stubObserver() {
  let callback: Callback = () => {};
  const disconnect = vi.fn();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: Callback) {
        callback = cb;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  return { fire: (isIntersecting: boolean) => callback([{ isIntersecting }]), disconnect };
}

const stubReducedMotion = (reduced: boolean) =>
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduced && query.includes("reduce") }));

const placeAt = (top: number) =>
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top } as DOMRect);

afterEach(() => vi.restoreAllMocks());

describe("Reveal", () => {
  it("leaves content visible when it starts on screen", () => {
    stubObserver();
    stubReducedMotion(false);
    placeAt(100);
    const { getByText } = render(<Reveal>content</Reveal>);
    expect(getByText("content").dataset.reveal).toBeUndefined();
  });

  it("hides content that starts below the viewport, then reveals it once", () => {
    const observer = stubObserver();
    stubReducedMotion(false);
    placeAt(5000);
    const { getByText } = render(<Reveal delay={150}>content</Reveal>);
    const el = getByText("content");
    expect(el.dataset.reveal).toBe("hidden");
    expect(el.style.transitionDelay).toBe("150ms");

    observer.fire(false);
    expect(el.dataset.reveal).toBe("hidden");
    observer.fire(true);
    expect(el.dataset.reveal).toBe("shown");
    expect(observer.disconnect).toHaveBeenCalled();
  });

  it("never hides anything for users who prefer reduced motion", () => {
    stubObserver();
    stubReducedMotion(true);
    placeAt(5000);
    const { getByText } = render(<Reveal>content</Reveal>);
    expect(getByText("content").dataset.reveal).toBeUndefined();
  });

  it("never hides anything where IntersectionObserver is unavailable", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    placeAt(5000);
    const { getByText } = render(<Reveal>content</Reveal>);
    expect(getByText("content").dataset.reveal).toBeUndefined();
  });
});
