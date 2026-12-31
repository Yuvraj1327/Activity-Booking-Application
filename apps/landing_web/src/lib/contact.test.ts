import { describe, expect, it, vi } from "vitest";
import { contactLimits, submitContactMessage, validateContact } from "./contact";
import type { ContactMessage } from "./contact";

const valid: ContactMessage = {
  name: "Asha Rao",
  email: "asha@example.org",
  subject: "Booking question",
  message: "Can you tell me how check-in works?",
};

describe("validateContact", () => {
  it("accepts a complete, valid message", () => {
    expect(validateContact(valid)).toEqual({});
  });

  it("requires every field", () => {
    const errors = validateContact({ name: " ", email: "", subject: "", message: "  " });
    expect(Object.keys(errors).sort()).toEqual(["email", "message", "name", "subject"]);
  });

  it("rejects invalid email addresses", () => {
    for (const email of ["asha", "asha@", "asha@example", "a b@example.org", "a@b.org, c@d.org"]) {
      expect(validateContact({ ...valid, email }).email, email).toBeTruthy();
    }
  });

  it("enforces length limits", () => {
    expect(validateContact({ ...valid, message: "short" }).message).toBeTruthy();
    expect(validateContact({ ...valid, message: "x".repeat(contactLimits.message.max + 1) }).message).toBeTruthy();
    expect(validateContact({ ...valid, subject: "x".repeat(contactLimits.subject.max + 1) }).subject).toBeTruthy();
    expect(validateContact({ ...valid, name: "x".repeat(contactLimits.name.max + 1) }).name).toBeTruthy();
  });
});

describe("submitContactMessage", () => {
  it("does not call the network and reports not_configured when there is no endpoint", async () => {
    const fetchImpl = vi.fn();
    const result = await submitContactMessage(valid, null, fetchImpl as unknown as typeof fetch);
    expect(result).toEqual({ status: "not_configured" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("posts trimmed JSON to a configured endpoint and reports sent only on 2xx", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const result = await submitContactMessage(
      { ...valid, name: "  Asha Rao  " },
      "https://api.example.org/contact",
      fetchImpl as unknown as typeof fetch,
    );
    expect(result).toEqual({ status: "sent" });
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example.org/contact");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ ...valid, name: "Asha Rao" });
  });

  it("sends no cookies or referrer, and gives up when the server hangs", async () => {
    const calls: RequestInit[] = [];
    const hanging = vi.fn((_url: string, init: RequestInit) => {
      calls.push(init);
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    });
    const result = await submitContactMessage(valid, "https://api.example.org/c", hanging as unknown as typeof fetch, 20);
    expect(result).toEqual({ status: "failed", reason: "The request timed out." });
    expect(calls[0].credentials).toBe("omit");
    expect(calls[0].referrerPolicy).toBe("no-referrer");
  });

  it("reports failure for a non-2xx answer and for network errors, never sent", async () => {
    const serverError = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    expect((await submitContactMessage(valid, "https://api.example.org/c", serverError as unknown as typeof fetch)).status).toBe(
      "failed",
    );
    const offline = vi.fn().mockRejectedValue(new TypeError("offline"));
    expect((await submitContactMessage(valid, "https://api.example.org/c", offline as unknown as typeof fetch)).status).toBe(
      "failed",
    );
  });
});
