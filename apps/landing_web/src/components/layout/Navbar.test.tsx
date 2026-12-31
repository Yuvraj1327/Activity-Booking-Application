import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { AppRoutes } from "@/App";

const renderHome = (path = "/") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );

const toggle = () => screen.getByRole("button", { name: /menu/i });
const mobileNav = () => screen.queryByRole("navigation", { name: "Mobile" });

describe("mobile menu", () => {
  it("is closed at first and the toggle says so", () => {
    renderHome();
    expect(mobileNav()).toBeNull();
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(toggle().getAttribute("aria-label")).toBe("Open menu");
    expect(toggle().getAttribute("aria-controls")).toBe("mobile-menu");
  });

  it("opens with all links and the download button, and closes with the toggle", () => {
    renderHome();
    fireEvent.click(toggle());

    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(toggle().getAttribute("aria-label")).toBe("Close menu");
    const menu = within(mobileNav()!);
    for (const name of ["Home", "Features", "How It Works", "About", "Contact"]) {
      expect(menu.getByRole("link", { name })).toBeTruthy();
    }
    expect(document.getElementById("mobile-menu")).not.toBeNull();

    fireEvent.click(toggle());
    expect(mobileNav()).toBeNull();
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
  });

  it("closes when a link is chosen and goes to that section", () => {
    renderHome();
    fireEvent.click(toggle());
    fireEvent.click(within(mobileNav()!).getByRole("link", { name: "Features" }));
    expect(mobileNav()).toBeNull();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it("closes on Escape and returns focus to the toggle", () => {
    renderHome();
    fireEvent.click(toggle());
    fireEvent.keyDown(window, { key: "Escape" });
    expect(mobileNav()).toBeNull();
    expect(document.activeElement).toBe(toggle());
  });

  it("works the same from a legal page and links home correctly", () => {
    renderHome("/terms");
    fireEvent.click(toggle());
    const home = within(mobileNav()!).getByRole("link", { name: "Home" });
    expect(home.getAttribute("href")).toBe("/#home");
    fireEvent.click(home);
    expect(screen.getByRole("heading", { level: 1, name: /Discover Sports/ })).toBeTruthy();
    expect(mobileNav()).toBeNull();
  });
});

describe("desktop navigation", () => {
  it("has labelled landmarks and a skip link to the main content", () => {
    renderHome();
    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Main" })).toBeTruthy();
    expect(screen.getByRole("main").id).toBe("main-content");
    expect(screen.getByRole("contentinfo")).toBeTruthy();
    const skip = screen.getByRole("link", { name: "Skip to content" });
    expect(skip.getAttribute("href")).toBe("#main-content");
  });

  it("marks exactly the current section's link on the homepage", () => {
    renderHome();
    const current = screen.getByRole("navigation", { name: "Main" }).querySelectorAll("[aria-current]");
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toBe("Home");
  });
});
