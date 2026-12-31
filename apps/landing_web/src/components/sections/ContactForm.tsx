import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import clsx from "clsx";
import { Info, Send } from "lucide-react";
import { siteConfig } from "@/config/site";
import { contactLimits, submitContactMessage, validateContact } from "@/lib/contact";
import type { ContactErrors, ContactMessage } from "@/lib/contact";

const EMPTY: ContactMessage = { name: "", email: "", subject: "", message: "" };

type Status =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "sent" }
  | { kind: "not_configured" }
  | { kind: "failed"; reason: string };

const fieldClass = (invalid: boolean) =>
  clsx(
    "w-full rounded-xl border bg-white px-4 text-base text-ink placeholder:text-muted transition-colors duration-200",
    "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/40",
    invalid ? "border-red-500" : "border-line hover:border-primary/40",
  );

type FieldProps = {
  name: keyof ContactMessage;
  label: string;
  value: string;
  error?: string;
  onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  type?: string;
  autoComplete?: string;
  multiline?: boolean;
  maxLength: number;
};

function Field({ name, label, value, error, onChange, type = "text", autoComplete, multiline, maxLength }: FieldProps) {
  const id = `contact-${name}`;
  const errorId = `${id}-error`;
  const shared = {
    id,
    name,
    value,
    onChange,
    maxLength,
    required: true,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errorId : undefined,
  } as const;

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-navy">
        {label}
      </label>
      {multiline ? (
        <textarea {...shared} rows={5} className={clsx(fieldClass(!!error), "resize-y py-3")} />
      ) : (
        <input {...shared} type={type} autoComplete={autoComplete} className={clsx(fieldClass(!!error), "h-12")} />
      )}
      {error && (
        <p id={errorId} className="mt-1.5 text-sm font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

export function ContactForm() {
  const [values, setValues] = useState<ContactMessage>(EMPTY);
  const [errors, setErrors] = useState<ContactErrors>({});
  const [validated, setValidated] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  const { email, formEndpoint } = siteConfig.contact;
  const configured = formEndpoint !== null;
  const sending = status.kind === "sending";

  const onChange = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const next = { ...values, [event.target.name]: event.target.value };
    setValues(next);
    // After the first failed submit, keep error messages in step with what the user types.
    if (validated) setErrors(validateContact(next));
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = validateContact(values);
    setErrors(found);
    setValidated(true);
    const firstInvalid = (Object.keys(EMPTY) as (keyof ContactMessage)[]).find((key) => found[key]);
    if (firstInvalid) {
      setStatus({ kind: "idle" });
      document.getElementById(`contact-${firstInvalid}`)?.focus();
      return;
    }

    setStatus({ kind: "sending" });
    const result = await submitContactMessage(values);
    if (result.status === "sent") {
      setValues(EMPTY);
      setValidated(false);
      setStatus({ kind: "sent" });
    } else if (result.status === "not_configured") {
      setStatus({ kind: "not_configured" });
    } else {
      setStatus({ kind: "failed", reason: result.reason });
    }
  };

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-labelledby="contact-form-title"
      className="rounded-3xl border border-line bg-white p-6 shadow-card sm:p-8"
    >
      <h3 id="contact-form-title" className="text-xl font-bold text-navy">
        Send us a message
      </h3>

      {!configured && (
        <div
          role="note"
          className="mt-4 flex gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950"
        >
          <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-amber-700" />
          <p>
            <strong>Message sending is not set up yet.</strong> This form checks your details but cannot deliver
            messages at the moment.
            {email && (
              <>
                {" "}
                Please email us at{" "}
                <a className="font-semibold underline" href={`mailto:${email}`}>
                  {email}
                </a>{" "}
                instead.
              </>
            )}
          </p>
        </div>
      )}

      <p className="mt-4 text-sm text-muted">All fields are required.</p>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <Field
          name="name"
          label="Full Name"
          value={values.name}
          error={errors.name}
          onChange={onChange}
          autoComplete="name"
          maxLength={contactLimits.name.max}
        />
        <Field
          name="email"
          label="Email Address"
          type="email"
          value={values.email}
          error={errors.email}
          onChange={onChange}
          autoComplete="email"
          maxLength={contactLimits.email.max}
        />
      </div>
      <div className="mt-5">
        <Field
          name="subject"
          label="Subject"
          value={values.subject}
          error={errors.subject}
          onChange={onChange}
          maxLength={contactLimits.subject.max}
        />
      </div>
      <div className="mt-5">
        <Field
          name="message"
          label="Message"
          multiline
          value={values.message}
          error={errors.message}
          onChange={onChange}
          maxLength={contactLimits.message.max}
        />
      </div>

      <button
        type="submit"
        disabled={sending}
        className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-7 text-base font-semibold text-white shadow-sm transition-colors duration-200 hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-70 sm:w-auto"
      >
        <Send aria-hidden className="size-4" />
        {sending ? "Sending…" : "Send message"}
      </button>

      {/* Outcome of the last submit. Only ever says "sent" after a real 2xx response. */}
      <div role="status" aria-live="polite" className="mt-4 empty:hidden">
        {status.kind === "sent" && (
          <p className="rounded-xl bg-green-50 p-3 text-sm font-medium text-green-800">
            Thank you. Your message was sent.
          </p>
        )}
        {status.kind === "not_configured" && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-900">
            Your message was <strong>not sent</strong>: message sending is not set up yet.
            {email && (
              <>
                {" "}
                Please email{" "}
                <a className="underline" href={`mailto:${email}`}>
                  {email}
                </a>
                .
              </>
            )}
          </p>
        )}
        {status.kind === "failed" && (
          <p className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-800">
            Your message was <strong>not sent</strong>. {status.reason} Please try again later.
          </p>
        )}
      </div>
    </form>
  );
}
