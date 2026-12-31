/** Strips a leading "www." so hosts compare consistently. */
const bareHost = (host: string) => host.replace(/^www\./, "");

/** Returns the URL only if it is https (and, when given, on an allowed host); otherwise null. */
export function verifiedUrl(raw: string | undefined, allowedHosts?: readonly string[]): string | null {
  if (!raw?.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:") return null;
    return !allowedHosts || allowedHosts.includes(bareHost(url.hostname)) ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Returns the address only if it looks like a single, plain e-mail address; otherwise null. */
export function verifiedEmail(raw: string | undefined): string | null {
  const value = raw?.trim();
  return value && /^[^\s@<>,;:]+@[^\s@<>,;:]+\.[^\s@<>,;:]{2,}$/.test(value) ? value : null;
}

/** Returns just the origin (https://host) of an https URL, without path, query or trailing slash; otherwise null. */
export function verifiedOrigin(raw: string | undefined): string | null {
  const url = verifiedUrl(raw);
  return url ? new URL(url).origin : null;
}
