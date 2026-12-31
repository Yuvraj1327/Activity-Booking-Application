import { afterEach, describe, expect, it, vi } from "vitest";

const KEYS = [
  "VITE_SITE_URL",
  "VITE_GOOGLE_PLAY_URL",
  "VITE_APP_STORE_URL",
  "VITE_OWNER_SIGNUP_URL",
  "VITE_CONTACT_EMAIL",
  "VITE_CONTACT_FORM_ENDPOINT",
  "VITE_SOCIAL_INSTAGRAM",
  "VITE_SOCIAL_FACEBOOK",
  "VITE_SOCIAL_X",
  "VITE_SOCIAL_LINKEDIN",
  "VITE_SOCIAL_YOUTUBE",
];

async function loadConfig(env: Record<string, string>) {
  vi.resetModules();
  for (const key of KEYS) vi.stubEnv(key, env[key] ?? "");
  return import("./site");
}

afterEach(() => vi.resetModules());

describe("site config", () => {
  it("has no store links, e-mail, form endpoint or social links until real values are set", async () => {
    const { siteConfig, socialLinks } = await loadConfig({});
    expect(siteConfig.storeLinks).toEqual({ googlePlay: null, appStore: null });
    expect(siteConfig.contact).toEqual({ email: null, formEndpoint: null });
    expect(siteConfig.ownerCta.url).toBeNull();
    expect(socialLinks).toEqual([]);
  });

  it("uses verified values when they are provided", async () => {
    const play = "https://play.google.com/store/apps/details?id=com.zuruv.zuruv";
    const { siteConfig, socialLinks } = await loadConfig({
      VITE_GOOGLE_PLAY_URL: play,
      VITE_APP_STORE_URL: "https://apps.apple.com/app/id1234567890",
      VITE_CONTACT_EMAIL: "support@zuruv.example",
      VITE_SOCIAL_INSTAGRAM: "https://www.instagram.com/zuruv",
    });
    expect(siteConfig.storeLinks.googlePlay).toBe(play);
    expect(siteConfig.storeLinks.appStore).toBe("https://apps.apple.com/app/id1234567890");
    expect(siteConfig.contact.email).toBe("support@zuruv.example");
    expect(socialLinks).toEqual([{ label: "Instagram", url: "https://www.instagram.com/zuruv" }]);
  });

  it("keeps only the origin of the site URL, and has none until the domain is set", async () => {
    expect((await loadConfig({})).siteConfig.siteUrl).toBeNull();
    expect((await loadConfig({ VITE_SITE_URL: "https://example.org/some/path/?x=1" })).siteConfig.siteUrl).toBe(
      "https://example.org",
    );
    expect((await loadConfig({ VITE_SITE_URL: "http://example.org" })).siteConfig.siteUrl).toBeNull();
  });

  it("rejects links on the wrong host or scheme instead of passing them through", async () => {
    const { siteConfig, socialLinks } = await loadConfig({
      VITE_GOOGLE_PLAY_URL: "https://example.com/zuruv",
      VITE_APP_STORE_URL: "http://apps.apple.com/app/id1",
      VITE_CONTACT_EMAIL: "not-an-email",
      VITE_SOCIAL_FACEBOOK: "https://instagram.com/zuruv",
    });
    expect(siteConfig.storeLinks).toEqual({ googlePlay: null, appStore: null });
    expect(siteConfig.contact.email).toBeNull();
    expect(socialLinks).toEqual([]);
  });
});
