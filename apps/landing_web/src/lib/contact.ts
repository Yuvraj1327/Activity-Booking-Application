import { siteConfig } from "@/config/site";

export type ContactMessage = {
  name: string;
  email: string;
  subject: string;
  message: string;
};

export type ContactErrors = Partial<Record<keyof ContactMessage, string>>;

export const contactLimits = {
  name: { min: 2, max: 100 },
  email: { max: 254 },
  subject: { min: 3, max: 150 },
  message: { min: 10, max: 2000 },
} as const;

const EMAIL_PATTERN = /^[^\s@<>,;:]+@[^\s@<>,;:]+\.[^\s@<>,;:]{2,}$/;

/** Frontend validation. Returns an error message per invalid field (empty object = valid). */
export function validateContact(input: ContactMessage): ContactErrors {
  const errors: ContactErrors = {};
  const name = input.name.trim();
  const email = input.email.trim();
  const subject = input.subject.trim();
  const message = input.message.trim();

  if (!name) errors.name = "Please enter your full name.";
  else if (name.length < contactLimits.name.min) errors.name = "Your name looks too short.";
  else if (name.length > contactLimits.name.max) errors.name = `Please keep your name under ${contactLimits.name.max} characters.`;

  if (!email) errors.email = "Please enter your email address.";
  else if (email.length > contactLimits.email.max || !EMAIL_PATTERN.test(email))
    errors.email = "Please enter a valid email address.";

  if (!subject) errors.subject = "Please enter a subject.";
  else if (subject.length < contactLimits.subject.min) errors.subject = "The subject looks too short.";
  else if (subject.length > contactLimits.subject.max)
    errors.subject = `Please keep the subject under ${contactLimits.subject.max} characters.`;

  if (!message) errors.message = "Please write a message.";
  else if (message.length < contactLimits.message.min)
    errors.message = `Please write at least ${contactLimits.message.min} characters.`;
  else if (message.length > contactLimits.message.max)
    errors.message = `Please keep your message under ${contactLimits.message.max} characters.`;

  return errors;
}

export type SubmitResult =
  | { status: "not_configured" }
  | { status: "sent" }
  | { status: "failed"; reason: string };

/**
 * Sends the message to `siteConfig.contact.formEndpoint`.
 *
 * No contact API exists in this repository, so the endpoint is unset and this returns
 * `not_configured` WITHOUT sending anything. When an endpoint is configured it receives
 * `POST` with `Content-Type: application/json` and the body
 *   { "name": string, "email": string, "subject": string, "message": string }
 * and any 2xx response counts as delivered. This request shape is a placeholder contract:
 * align it with the real API when one is built. "sent" is only ever returned after a 2xx.
 */
export async function submitContactMessage(
  input: ContactMessage,
  endpoint: string | null = siteConfig.contact.formEndpoint,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 10_000,
): Promise<SubmitResult> {
  if (!endpoint) return { status: "not_configured" };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Never send the visitor's cookies or our page URL to the endpoint.
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
      body: JSON.stringify({
        name: input.name.trim(),
        email: input.email.trim(),
        subject: input.subject.trim(),
        message: input.message.trim(),
      }),
    });
    return response.ok ? { status: "sent" } : { status: "failed", reason: `The server answered ${response.status}.` };
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "AbortError";
    return { status: "failed", reason: timedOut ? "The request timed out." : "Could not reach the server." };
  } finally {
    clearTimeout(timer);
  }
}
