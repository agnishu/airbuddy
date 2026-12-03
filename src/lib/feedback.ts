export const FEEDBACK_KINDS = [
  { value: "problem", label: "Something isn't working" },
  { value: "idea", label: "An idea or a feature I'd like" },
  { value: "other", label: "Something else" },
] as const;

export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]["value"];

export const FEEDBACK_MAX = 2000;

/** Checks and tidies a feedback form before it is saved. */
export function cleanFeedback(raw: { kind: unknown; message: unknown; page: unknown; device: unknown }):
  | { error: "kind" | "message" }
  | { kind: FeedbackKind; message: string; page: string | null; device: string | null } {
  const kind = FEEDBACK_KINDS.find((k) => k.value === raw.kind)?.value;
  if (!kind) return { error: "kind" };
  const message = typeof raw.message === "string" ? raw.message.trim() : "";
  if (!message) return { error: "message" };
  // Only an in-app path, so the dashboard never shows a link somewhere else.
  const page = typeof raw.page === "string" && /^\/[\w\-/]*$/.test(raw.page) ? raw.page.slice(0, 200) : null;
  const device = typeof raw.device === "string" && raw.device ? raw.device.slice(0, 300) : null;
  return { kind, message: message.slice(0, FEEDBACK_MAX), page, device };
}

/** "Android · Chrome", "iPhone · Safari" and so on, from a browser's user agent. */
export function deviceSummary(ua: string | null) {
  if (!ua) return "";
  const os = /iPhone|iPad/.test(ua) ? (ua.includes("iPad") ? "iPad" : "iPhone") : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "";
  const browser = /EdgA?\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return [os, browser].filter(Boolean).join(" · ");
}
