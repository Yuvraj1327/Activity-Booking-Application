// The same pages, but with every verified value configured: proves the wiring from config to UI.
// (src/app.test.tsx covers the real default, where none of these exist.)
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";

const PLAY = "https://play.google.com/store/apps/details?id=com.zuruv.zuruv";
const STORE = "https://apps.apple.com/app/id1234567890";
const ENDPOINT = "https://api.example.org/contact";

vi.mock("@/config/site", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/config/site")>();
  return {
    ...actual,
    siteConfig: {
      ...actual.siteConfig,
      storeLinks: { googlePlay: PLAY, appStore: STORE },
      ownerCta: { label: "Get Started", url: "https://example.org/owners" },
      contact: { email: "support@zuruv.example", formEndpoint: ENDPOINT },
    },
    socialLinks: [{ label: "Instagram", url: "https://www.instagram.com/zuruv" }],
  };
});

// Imported after vi.mock is registered (vi.mock is hoisted above imports).
const { AppRoutes } = await import("@/App");
const renderHome = () =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      <AppRoutes />
    </MemoryRouter>,
  );

afterEach(() => vi.restoreAllMocks());

describe("with verified store URLs", () => {
  it("renders real, safe store links everywhere and no 'Coming soon' buttons", () => {
    renderHome();
    expect(screen.queryAllByRole("button", { name: /Coming soon/ })).toHaveLength(0);

    const play = screen.getAllByRole("link", { name: /Google Play/ });
    const store = screen.getAllByRole("link", { name: /App Store/ });
    expect(play).toHaveLength(3); // hero, download section, footer
    expect(store).toHaveLength(3);
    for (const link of play) expect(link.getAttribute("href")).toBe(PLAY);
    for (const link of store) expect(link.getAttribute("href")).toBe(STORE);
    for (const link of [...play, ...store]) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    }
    expect(screen.queryByText(/Store links will go live here/)).toBeNull();
  });
});

describe("with a configured owner link", () => {
  it("sends the owners button there, safely", () => {
    renderHome();
    const cta = screen.getByRole("link", { name: /Get Started/ });
    expect(cta.getAttribute("href")).toBe("https://example.org/owners");
    expect(cta.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.queryByText(/sign up inside the ZURUV app/)).toBeNull();
  });
});

describe("with a verified e-mail and social link", () => {
  it("shows them in the contact section and footer", () => {
    renderHome();
    const mails = Array.from(document.querySelectorAll('a[href^="mailto:"]'));
    expect(mails.length).toBeGreaterThanOrEqual(2);
    for (const mail of mails) expect(mail.getAttribute("href")).toBe("mailto:support@zuruv.example");

    const insta = screen.getAllByRole("link", { name: "Instagram" });
    expect(insta.length).toBeGreaterThanOrEqual(2); // contact section + footer
    for (const link of insta) expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });
});

describe("with a configured contact endpoint", () => {
  const fill = () => {
    fireEvent.change(screen.getByLabelText("Full Name"), { target: { name: "name", value: "Asha Rao" } });
    fireEvent.change(screen.getByLabelText("Email Address"), { target: { name: "email", value: "asha@example.org" } });
    fireEvent.change(screen.getByLabelText("Subject"), { target: { name: "subject", value: "Booking question" } });
    fireEvent.change(screen.getByLabelText("Message"), { target: { name: "message", value: "How does check-in work?" } });
  };
  const form = () => screen.getByRole("form", { name: "Send us a message" });

  it("drops the 'not set up' banner", () => {
    renderHome();
    expect(screen.queryByText(/Message sending is not set up yet/)).toBeNull();
  });

  it("says 'sent' only after the server accepts the message, and clears the form", async () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchSpy);
    renderHome();
    fill();
    fireEvent.submit(form());

    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/Your message was sent/));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toBe(ENDPOINT);
    expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toBe("");
  });

  it("reports a failure honestly and keeps what the visitor typed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    renderHome();
    fill();
    fireEvent.submit(form());

    await waitFor(() => expect(within(screen.getByRole("status")).getByText(/not sent/)).toBeTruthy());
    expect(screen.getByRole("status").textContent).not.toMatch(/Your message was sent/);
    expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toBe("How does check-in work?");
  });

  it("does not call the server when the form is invalid", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    renderHome();
    fireEvent.submit(form());
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.getByText("Please enter your full name.")).toBeTruthy();
  });
});
