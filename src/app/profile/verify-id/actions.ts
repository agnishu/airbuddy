"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createDigilockerLink, EkycError } from "@/lib/ekyc";
import { getLimit } from "@/lib/limitSettings";
import { isProfileComplete, PROFILE_FIELDS } from "@/lib/profile";
import { createServiceClient, requireUser } from "@/lib/supabase/server";

function safeBack(back: string) {
  return back.startsWith("/") && !back.startsWith("//") ? back : "/profile";
}

function startOfMonthUtc() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

/** Starts a DigiLocker ID check and sends the rider to DigiLocker. Optional, once per profile. */
export async function startIdCheck(formData: FormData) {
  const { supabase, user } = await requireUser();
  const back = safeBack(String(formData.get("back") ?? "/profile"));
  const fail = (code: string) => redirect(`/profile/verify-id?error=${code}&back=${encodeURIComponent(back)}`);

  const { data: profile } = await supabase.from("profiles").select(`${PROFILE_FIELDS}, id_verified_at`).eq("id", user.id).single();
  if (!isProfileComplete(profile)) redirect("/profile");
  if (profile?.id_verified_at) redirect(`/profile/verify-id?back=${encodeURIComponent(back)}`);

  const admin = createServiceClient();
  // Both caps are set on the admin page (Limits); tries per day keeps repeat taps from running up the bill.
  const [monthCap, triesPerDay, { count: monthCount }, { count: myCount }] = await Promise.all([
    getLimit("id_checks_monthly"),
    getLimit("id_checks_per_rider_daily"),
    admin.from("id_checks").select("id", { count: "exact", head: true }).gte("created_at", startOfMonthUtc()),
    admin.from("id_checks").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", new Date(Date.now() - 86_400_000).toISOString()),
  ]);
  if ((monthCount ?? 0) >= monthCap) fail("busy");
  if ((myCount ?? 0) >= triesPerDay) fail("tries");

  const h = await headers();
  // Back to the same address the rider is on, so they stay logged in.
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "airbuddy.co.in";
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.)/.test(host) ? "http" : "https");
  const origin = `${proto}://${host}`;
  let link: { url: string; reference: string };
  try {
    link = await createDigilockerLink(`${origin}/profile/verify-id?back=${encodeURIComponent(back)}`);
  } catch (e) {
    return fail(e instanceof EkycError && /refused/.test(e.message) ? "setup" : "service");
  }
  const { error } = await admin.from("id_checks").insert({ user_id: user.id, reference_id: link.reference });
  if (error) fail("service");
  redirect(link.url);
}
