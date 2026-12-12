/**
 * Which ad (if any) brought a visitor here, read from the UTM tags on the link they tapped,
 * e.g. ?utm_source=ig&utm_medium=paid_social&utm_campaign=blr_launch_dec26&utm_content=3am-poster.
 *
 * The proxy keeps the first tagged visit in a cookie for 30 days; when the visitor finishes
 * signing up, the tags are saved with their account so the admin page can count sign-ups per ad.
 * No personal data: only the tags Meta (or whoever made the link) put in it.
 */

export const AD_COOKIE = "airbuddy_ad";
export const AD_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

export type AdSource = { source: string; medium: string | null; campaign: string | null; content: string | null };

/** Tags are short labels; anything else (spaces, quotes, very long values) is trimmed away. */
export function cleanTag(value: string | null | undefined): string | null {
  if (value == null) return null;
  const cleaned = value
    .trim()
    .replace(/[^\w.\-+ ]/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 80)
    .trim();
  return cleaned || null;
}

/** The ad tags in a URL's query, or null when there is no utm_source. */
export function adSourceFromParams(params: URLSearchParams): AdSource | null {
  const source = cleanTag(params.get("utm_source"));
  if (!source) return null;
  return {
    source: source.toLowerCase(),
    medium: cleanTag(params.get("utm_medium")),
    campaign: cleanTag(params.get("utm_campaign")),
    content: cleanTag(params.get("utm_content")),
  };
}

export function encodeAdSource(ad: AdSource): string {
  return encodeURIComponent(JSON.stringify(ad));
}

/** Reads the cookie back; anything that isn't what we wrote is ignored. */
export function decodeAdSource(raw: string | undefined): AdSource | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(decodeURIComponent(raw)) as Record<string, unknown>;
    const source = cleanTag(typeof v.source === "string" ? v.source : null);
    if (!source) return null;
    const tag = (k: string) => cleanTag(typeof v[k] === "string" ? (v[k] as string) : null);
    return { source: source.toLowerCase(), medium: tag("medium"), campaign: tag("campaign"), content: tag("content") };
  } catch {
    return null;
  }
}

/** A friendly name for where a sign-up came from, for the admin page. */
export function sourceLabel(source: string): string {
  const s = source.toLowerCase();
  if (s === "ig" || s === "instagram") return "Instagram";
  if (s === "fb" || s === "facebook") return "Facebook";
  if (s === "msg" || s === "messenger") return "Messenger";
  if (s === "an") return "Meta Audience Network";
  if (s === "whatsapp" || s === "wa") return "WhatsApp";
  return source;
}

export type InAppBrowser = { app: string; android: boolean } | null;

/**
 * Apps that open links in their own built-in browser. Google refuses its sign-in there
 * ("disallowed_useragent") and Add to Home Screen isn't offered, so we suggest Chrome or Safari.
 */
export function inAppBrowser(userAgent: string | null | undefined): InAppBrowser {
  const ua = userAgent ?? "";
  const android = /Android/i.test(ua);
  if (/Instagram/i.test(ua)) return { app: "Instagram", android };
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua)) return { app: "Facebook", android };
  if (/LinkedInApp/i.test(ua)) return { app: "LinkedIn", android };
  if (/Snapchat/i.test(ua)) return { app: "Snapchat", android };
  if (/\bLine\//i.test(ua)) return { app: "LINE", android };
  return null;
}

/** On Android, this link asks the phone to open the page in Chrome instead of the app's browser. */
export function chromeIntentUrl(pageUrl: string): string {
  const u = new URL(pageUrl);
  return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(pageUrl)};end`;
}

export type AdRow = { source: string; campaign: string | null; content: string | null };
export type AdStat = { source: string; campaign: string | null; content: string | null; visits: number; signups: number };

/** Visits and sign-ups per ad (source + campaign + ad name), most sign-ups first. */
export function adStats(landings: AdRow[], signups: AdRow[]): AdStat[] {
  const byAd = new Map<string, AdStat>();
  const keyOf = (r: AdRow) => JSON.stringify([r.source, r.campaign ?? null, r.content ?? null]);
  const get = (r: AdRow) => {
    const key = keyOf(r);
    let s = byAd.get(key);
    if (!s) byAd.set(key, (s = { source: r.source, campaign: r.campaign ?? null, content: r.content ?? null, visits: 0, signups: 0 }));
    return s;
  };
  for (const r of landings) get(r).visits++;
  for (const r of signups) get(r).signups++;
  return [...byAd.values()].sort((a, b) => b.signups - a.signups || b.visits - a.visits);
}
