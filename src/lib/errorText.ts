/**
 * Turns console.error-style arguments ("[places] autocomplete failed:", details) into the
 * service name and one line of text for the dashboard's error log.
 */
export function errorText(args: unknown[]): { source: string; message: string } {
  const text = args
    .map((a) => {
      if (typeof a === "string") return a;
      if (a instanceof Error) return a.message;
      try {
        return JSON.stringify(a);
      } catch {
        return String(a);
      }
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const m = text.match(/^\[([\w-]+)\]\s*(.*)$/);
  return {
    source: m ? m[1] : "app",
    message: (m ? m[2] : text).slice(0, 1000) || "(no message)",
  };
}

/** Error messages that usually mean an API key or account setting is wrong, not a passing glitch. */
export function looksLikeKeyProblem(message: string) {
  return /HTTP (401|403)\b|REQUEST_DENIED|API key|not subscribed|PERMISSION_DENIED|BILLING|insufficient (balance|credit)/i.test(message);
}
