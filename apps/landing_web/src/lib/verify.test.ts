import { describe, expect, it } from "vitest";
import { verifiedEmail, verifiedUrl } from "./verify";

const PLAY = "https://play.google.com/store/apps/details?id=com.zuruv.zuruv";

describe("verifiedUrl", () => {
  it("accepts an https URL on an allowed host", () => {
    expect(verifiedUrl(PLAY, ["play.google.com"])).toBe(PLAY);
  });

  it("ignores a leading www. when comparing hosts", () => {
    expect(verifiedUrl("https://www.instagram.com/zuruv", ["instagram.com"])).toBe("https://www.instagram.com/zuruv");
  });

  it("rejects empty, missing and malformed values", () => {
    expect(verifiedUrl(undefined, ["play.google.com"])).toBeNull();
    expect(verifiedUrl("", ["play.google.com"])).toBeNull();
    expect(verifiedUrl("   ", ["play.google.com"])).toBeNull();
    expect(verifiedUrl("not a url", ["play.google.com"])).toBeNull();
  });

  it("rejects non-https schemes", () => {
    expect(verifiedUrl("http://play.google.com/store", ["play.google.com"])).toBeNull();
    expect(verifiedUrl("javascript:alert(1)", ["play.google.com"])).toBeNull();
  });

  it("rejects the wrong host, including look-alikes", () => {
    expect(verifiedUrl("https://example.com/app", ["play.google.com"])).toBeNull();
    expect(verifiedUrl("https://play.google.com.evil.example/app", ["play.google.com"])).toBeNull();
    expect(verifiedUrl("https://evilplay.google.com/app", ["play.google.com"])).toBeNull();
  });

  it("accepts any https host when no host list is given", () => {
    expect(verifiedUrl("https://example.org/join")).toBe("https://example.org/join");
  });
});

describe("verifiedEmail", () => {
  it("accepts a plain address", () => {
    expect(verifiedEmail("  hello@zuruv.example ")).toBe("hello@zuruv.example");
  });

  it("rejects empty, malformed and multiple addresses", () => {
    expect(verifiedEmail(undefined)).toBeNull();
    expect(verifiedEmail("")).toBeNull();
    expect(verifiedEmail("nope")).toBeNull();
    expect(verifiedEmail("a@b")).toBeNull();
    expect(verifiedEmail("a@b.com, c@d.com")).toBeNull();
    expect(verifiedEmail("a b@c.com")).toBeNull();
  });
});
