import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { AppRoutes } from "@/App";
import { navLinks } from "@/content/navigation";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

const h1 = (name: RegExp | string) => screen.getByRole("heading", { level: 1, name });

describe("routes", () => {
  it("renders the homepage, both legal pages and a 404", () => {
    renderAt("/");
    expect(h1(/Discover Sports/)).toBeTruthy();
  });

  it("renders the Privacy Policy at /privacy", () => {
    renderAt("/privacy");
    expect(h1("Privacy Policy")).toBeTruthy();
    expect(document.title).toBe("Privacy Policy | ZURUV");
  });

  it("renders the Terms & Conditions at /terms", () => {
    renderAt("/terms");
    expect(h1("Terms & Conditions")).toBeTruthy();
    expect(document.title).toBe("Terms & Conditions | ZURUV");
  });

  it("renders a not-found page for unknown paths, with a way home", () => {
    renderAt("/does-not-exist");
    expect(h1("Page not found")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to home" }).getAttribute("href")).toBe("/");
  });
});

describe("homepage structure", () => {
  it("has the sections in the intended order with unique ids", () => {
    renderAt("/");
    const ids = Array.from(document.querySelectorAll("main section[id]")).map((el) => el.id);
    expect(ids).toEqual(["home", "features", "how-it-works", "about", "owners", "download", "contact"]);

    const all = Array.from(document.querySelectorAll("[id]")).map((el) => el.id);
    expect(new Set(all).size).toBe(all.length);
  });

  it("keeps the Step 1 and Step 2 content intact", () => {
    renderAt("/");
    expect(screen.getByText("Everything you need to play more")).toBeTruthy();
    expect(screen.getByText("From search to game day in four steps")).toBeTruthy();
    expect(screen.getByText("Making Every Game Easier to Play")).toBeTruthy();
    expect(screen.getByText("Bring Your Sports Venue Online with ZURUV")).toBeTruthy();
    expect(screen.getByText("Your Next Game Starts with ZURUV")).toBeTruthy();
    expect(screen.getByText("Get in Touch")).toBeTruthy();
  });
});

describe("link targets", () => {
  it("every internal link on the homepage resolves to a real section or route", () => {
    renderAt("/");
    const routes = new Set(["/", "/privacy", "/terms"]);
    const links = Array.from(document.querySelectorAll("a[href]"));
    expect(links.length).toBeGreaterThan(15);

    for (const link of links) {
      const href = link.getAttribute("href")!;
      if (href.startsWith("/#")) {
        expect(document.getElementById(href.slice(2)), `${href} has no matching section`).not.toBeNull();
      } else if (href.startsWith("#")) {
        expect(document.getElementById(href.slice(1)), `${href} has no matching element`).not.toBeNull();
      } else if (href.startsWith("/")) {
        expect(routes.has(href), `${href} is not a route`).toBe(true);
      } else {
        // External links must be https and open safely.
        expect(href.startsWith("https://"), href).toBe(true);
        expect(link.getAttribute("rel")).toContain("noopener");
      }
    }
  });

  it("the navbar links to every section and the Download App button goes to the download section", () => {
    renderAt("/");
    const main = within(screen.getByRole("navigation", { name: "Main" }));
    for (const link of navLinks) {
      expect(main.getByRole("link", { name: link.label }).getAttribute("href")).toBe(`/#${link.id}`);
    }
    const cta = screen.getAllByRole("link", { name: /Download App/ });
    expect(cta.length).toBeGreaterThan(0);
    for (const el of cta) expect(el.getAttribute("href")).toBe("/#download");
  });

  it("the owners 'Get Started' button falls back to the download section when no URL is configured", () => {
    renderAt("/");
    expect(screen.getByRole("link", { name: /Get Started/ }).getAttribute("href")).toBe("/#download");
  });
});

describe("store links", () => {
  it("shows disabled 'Coming soon' buttons and no store links while no verified URL is configured", () => {
    renderAt("/");
    const buttons = screen.getAllByRole("button", { name: /Coming soon on/ });
    expect(buttons).toHaveLength(4); // hero + download section, Google Play and App Store
    for (const button of buttons) expect((button as HTMLButtonElement).disabled).toBe(true);

    const hrefs = Array.from(document.querySelectorAll("a[href]")).map((a) => a.getAttribute("href")!);
    expect(hrefs.some((href) => /play\.google\.com|apps\.apple\.com|itunes\.apple\.com/.test(href))).toBe(false);
  });
});

describe("footer", () => {
  it("has brand, quick links, download, legal, contact and a dynamic copyright", () => {
    renderAt("/");
    const footer = within(screen.getByRole("contentinfo"));

    expect(footer.getByRole("img", { name: "ZURUV" })).toBeTruthy();
    expect(footer.getByText(/sports venue discovery and booking platform/)).toBeTruthy();

    for (const link of navLinks) {
      expect(footer.getByRole("link", { name: link.label }).getAttribute("href")).toBe(`/#${link.id}`);
    }
    expect(footer.getByRole("link", { name: "Privacy Policy" }).getAttribute("href")).toBe("/privacy");
    expect(footer.getByRole("link", { name: "Terms & Conditions" }).getAttribute("href")).toBe("/terms");

    // Store entries are plain text (not links) while no URL is verified.
    expect(footer.queryByRole("link", { name: /Google Play/ })).toBeNull();
    expect(footer.queryByRole("link", { name: /App Store/ })).toBeNull();
    expect(footer.getByText(/Google Play/)).toBeTruthy();

    expect(footer.getByText(/All rights reserved/).textContent).toBe(
      `© ${new Date().getFullYear()} ZURUV. All rights reserved.`,
    );
  });
});

describe("navigating from a legal page", () => {
  it("Home in the navbar returns to the homepage", () => {
    renderAt("/privacy");
    const main = within(screen.getByRole("navigation", { name: "Main" }));
    const home = main.getByRole("link", { name: "Home" });
    expect(home.getAttribute("href")).toBe("/#home");
    fireEvent.click(home);
    expect(h1(/Discover Sports/)).toBeTruthy();
  });

  it("section links in the navbar navigate back to the homepage section", () => {
    renderAt("/terms");
    fireEvent.click(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Contact" }));
    expect(document.getElementById("contact")).not.toBeNull();
    expect(h1(/Discover Sports/)).toBeTruthy();
  });

  it("'Back to home' returns to the homepage", () => {
    renderAt("/privacy");
    fireEvent.click(screen.getByRole("link", { name: "Back to home" }));
    expect(h1(/Discover Sports/)).toBeTruthy();
  });

  it("legal pages link to each other, and the navbar highlights nothing there", () => {
    renderAt("/privacy");
    const terms = screen.getAllByRole("link", { name: "Terms & Conditions" });
    expect(terms.length).toBeGreaterThanOrEqual(2); // in-page link and footer
    for (const link of terms) expect(link.getAttribute("href")).toBe("/terms");
    expect(document.querySelectorAll('nav[aria-label="Main"] [aria-current]')).toHaveLength(0);
  });

  it("the footer legal links open the legal pages", () => {
    renderAt("/");
    fireEvent.click(within(screen.getByRole("contentinfo")).getByRole("link", { name: "Privacy Policy" }));
    expect(h1("Privacy Policy")).toBeTruthy();
  });
});

describe("legal pages are clearly drafts", () => {
  it.each(["/privacy", "/terms"])("%s says it is not approved and shows highlighted placeholders", (path) => {
    renderAt(path);
    expect(screen.getByRole("note").textContent).toMatch(/Draft: not yet approved/);
    expect(screen.getByRole("note").textContent).toMatch(/must be reviewed and approved before public launch/);
    expect(document.querySelectorAll("mark").length).toBeGreaterThan(3);
    // No unreplaced raw markers.
    expect(document.body.textContent).not.toContain("[[");
  });
});

describe("contact form", () => {
  const form = () => screen.getByRole("form", { name: "Send us a message" });

  it("tells the visitor that sending is not set up and has all four fields", () => {
    renderAt("/");
    expect(screen.getByText(/Message sending is not set up yet/)).toBeTruthy();
    for (const label of ["Full Name", "Email Address", "Subject", "Message"]) {
      expect(within(form()).getByLabelText(label)).toBeTruthy();
    }
    expect(within(form()).getByRole("button", { name: "Send message" })).toBeTruthy();
  });

  it("shows validation errors for an empty submit and focuses the first invalid field", () => {
    renderAt("/");
    fireEvent.submit(form());
    expect(screen.getByText("Please enter your full name.")).toBeTruthy();
    expect(screen.getByText("Please enter your email address.")).toBeTruthy();
    expect(screen.getByText("Please enter a subject.")).toBeTruthy();
    expect(screen.getByText("Please write a message.")).toBeTruthy();
    expect(document.activeElement?.id).toBe("contact-name");
    expect(screen.getByLabelText("Full Name").getAttribute("aria-invalid")).toBe("true");
  });

  it("never claims success and never calls the network when no endpoint is configured", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    renderAt("/");

    fireEvent.change(screen.getByLabelText("Full Name"), { target: { name: "name", value: "Asha Rao" } });
    fireEvent.change(screen.getByLabelText("Email Address"), { target: { name: "email", value: "asha@example.org" } });
    fireEvent.change(screen.getByLabelText("Subject"), { target: { name: "subject", value: "Booking question" } });
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { name: "message", value: "How does QR check-in work at a venue?" },
    });
    fireEvent.submit(form());

    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/not sent/));
    expect(screen.getByRole("status").textContent).toMatch(/message sending is not set up yet/);
    expect(document.body.textContent).not.toMatch(/Your message was sent/);
    expect(fetchSpy).not.toHaveBeenCalled();
    // The visitor's text is kept so nothing is lost.
    expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toContain("QR check-in");
  });
});

describe("contact details", () => {
  it("does not invent an e-mail address or social links", () => {
    renderAt("/");
    expect(document.querySelectorAll('a[href^="mailto:"]')).toHaveLength(0);
    expect(screen.getByText(/support email address will be published here soon/i)).toBeTruthy();
    expect(screen.queryByText("Follow us")).toBeNull();
  });
});
