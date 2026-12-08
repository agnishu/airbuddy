/**
 * Reading Message Central eKYC Now's DigiLocker answers. Their docs list the fields but not the
 * exact JSON keys or nesting, so these look for the field by name anywhere in the answer.
 * Pure functions, so they can be tested without the service.
 */

type Json = unknown;

/** Every [key, value] pair in a JSON answer, depth first. */
function* entries(obj: Json, depth = 0): Generator<[string, Json, Record<string, Json>]> {
  if (depth > 6 || obj === null || typeof obj !== "object") return;
  if (Array.isArray(obj)) {
    for (const v of obj) yield* entries(v, depth + 1);
    return;
  }
  const rec = obj as Record<string, Json>;
  for (const [k, v] of Object.entries(rec)) {
    yield [k.toLowerCase(), v, rec];
    yield* entries(v, depth + 1);
  }
}

/** The first text value under any of these keys (case-insensitive) that passes the check. */
export function findText(obj: Json, keys: string[], ok: (v: string) => boolean = () => true): string | null {
  const want = keys.map((k) => k.toLowerCase());
  for (const name of want) {
    for (const [k, v] of entries(obj)) {
      if (k !== name) continue;
      const s = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : null;
      if (s && ok(s)) return s;
    }
  }
  return null;
}

/** A web link the rider can be sent to: https, or plain http only on this machine (the test stand-in). */
export function isLinkUrl(v: string) {
  return /^https:\/\//i.test(v) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(v);
}

/** The DigiLocker page link and the reference to check on it later, from the create-link answer. */
export function readLink(body: Json): { url: string; reference: string } | null {
  const url = findText(body, ["url", "consent_url", "digilocker_url", "authorization_url", "link"], isLinkUrl);
  const reference = findText(body, ["reference_id", "digilocker_request_id", "verification_id", "request_id", "id"]);
  return url && reference ? { url, reference } : null;
}

export type LinkStatus = "PENDING" | "AUTHENTICATED" | "EXPIRED" | "DENIED";
const STATUSES = ["PENDING", "AUTHENTICATED", "EXPIRED", "DENIED"];

/** Where the rider is in DigiLocker. Other "status" fields (like api_status: SUCCESS) are skipped. */
export function readStatus(body: Json): LinkStatus | null {
  const s = findText(body, ["url_status", "digilocker_status", "status"], (v) => STATUSES.includes(v.toUpperCase()));
  return s ? (s.toUpperCase() as LinkStatus) : null;
}

/** Aadhaar gender (M, F, T, Male, Female, Transgender) as a profile gender. */
export function idGender(v: string | null): "female" | "male" | "other" | null {
  const g = (v ?? "").trim().toUpperCase();
  if (g === "F" || g === "FEMALE") return "female";
  if (g === "M" || g === "MALE") return "male";
  if (g === "T" || g === "O" || g === "TRANSGENDER" || g === "OTHER" || g === "OTHERS") return "other";
  return null;
}

/** "RAHUL  KUMAR SHARMA" → "Rahul Kumar Sharma". Names already in mixed case are kept as they are. */
export function tidyName(v: string | null): string | null {
  const name = (v ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!name) return null;
  const shouty = name === name.toUpperCase() || name === name.toLowerCase();
  if (!shouty) return name;
  return name.toLowerCase().replace(/(^|[\s.'-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/** Name and gender from the Aadhaar answer, read from the same part of it. */
export function readIdDetails(body: Json): { name: string; gender: "female" | "male" | "other" } | null {
  for (const [k, v, parent] of entries(body)) {
    if (k !== "gender" || typeof v !== "string") continue;
    const gender = idGender(v);
    const name = tidyName(findText(parent, ["name", "full_name", "name_as_per_aadhaar", "aadhaar_name"]));
    if (gender && name) return { name, gender };
  }
  return null;
}

/** The shape of an answer (keys only, never values), for the error log when it can't be read. */
export function shapeOf(obj: Json, depth = 0): Json {
  if (depth > 4) return "…";
  if (Array.isArray(obj)) return obj.length ? [shapeOf(obj[0], depth + 1)] : [];
  if (obj && typeof obj === "object")
    return Object.fromEntries(Object.entries(obj as Record<string, Json>).map(([k, v]) => [k, shapeOf(v, depth + 1)]));
  return typeof obj;
}

/** What the rider sees about the changes made from their ID. */
export function changeNote(input: { name: string; gender: string; nameChanged: boolean; genderChanged: boolean }) {
  const label = input.gender === "female" ? "woman" : input.gender === "male" ? "man" : "non-binary or other";
  if (input.nameChanged && input.genderChanged)
    return `We've updated your name to ${input.name} and your gender to ${label}, to match your ID.`;
  if (input.nameChanged) return `We've updated your name to ${input.name}, to match your ID.`;
  if (input.genderChanged) return `We've updated your gender to ${label}, to match your ID.`;
  return null;
}
