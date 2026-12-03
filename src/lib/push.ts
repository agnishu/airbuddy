import "server-only";
import webpush from "web-push";
import { supabaseSecretKey } from "@/lib/supabase/env";
import { createServiceClient } from "@/lib/supabase/server";
import { logError } from "@/lib/errorLog";

/** Web push needs a VAPID key pair (see README). Without it, alerts stay queued and expire. */
export function pushConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && supabaseSecretKey());
}

let vapidSet = false;
function setVapid() {
  if (vapidSet) return;
  const site = process.env.NEXT_PUBLIC_SITE_URL
    ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://airbuddy.app");
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || site, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  vapidSet = true;
}

type Notification = { id: number; user_id: string; title: string; body: string; url: string; tag: string | null };
type Subscription = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };

/**
 * Sends every queued alert to each of the rider's devices. Called right after any action that
 * can create alerts; each alert is claimed once, so overlapping calls don't send twice.
 */
export async function deliverPending() {
  if (!pushConfigured()) return;
  setVapid();
  const db = createServiceClient();
  const { data: claimed, error } = await db.rpc("claim_notifications", { p_limit: 100 });
  if (error) {
    await logError("[push] claim_notifications failed:", error.message);
    return;
  }
  const alerts = (claimed ?? []) as Notification[];
  if (!alerts.length) return;

  const users = [...new Set(alerts.map((a) => a.user_id))];
  const { data: subs } = await db.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth").in("user_id", users);
  const byUser = new Map<string, Subscription[]>();
  for (const s of (subs ?? []) as Subscription[]) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);

  const gone: string[] = [];
  await Promise.all(
    alerts.flatMap((a) =>
      (byUser.get(a.user_id) ?? []).map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify({ title: a.title, body: a.body, url: a.url, tag: a.tag }),
            { TTL: 3600, urgency: "high" },
          );
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          // 404/410: the browser dropped this subscription (app removed, permission revoked).
          if (status === 404 || status === 410) gone.push(s.id);
          else await logError(`[push] send failed with HTTP ${status ?? "?"}`);
        }
      }),
    ),
  );
  if (gone.length) await db.from("push_subscriptions").delete().in("id", gone);
}
