"use server";

import { after } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AD_COOKIE, decodeAdSource } from "@/lib/adSource";
import { deliverPending } from "@/lib/push";
import { createServiceClient, requireUser } from "@/lib/supabase/server";
import { logError } from "@/lib/errorLog";
import { redeemPhoneCode } from "@/lib/phoneCode";

const GENDERS = ["female", "male", "other"];

function safeNext(next: string) {
  return next.startsWith("/") && !next.startsWith("//") ? next : "/trips";
}

export async function saveProfile(formData: FormData) {
  const { supabase, user } = await requireUser();
  const fullName = String(formData.get("full_name") ?? "").trim().slice(0, 80);
  const gender = String(formData.get("gender") ?? "");
  const next = String(formData.get("next") ?? "/trips");
  const back = (error: string) => redirect(`/profile?error=${error}&next=${encodeURIComponent(next)}`);
  const { data: current } = await supabase.from("profiles").select("terms_accepted_at, gender, full_name").eq("id", user.id).single();
  // Gender is chosen once and then locked (the database enforces this too).
  const lockedGender = current?.gender ?? null;
  // So is the name, once the profile is set up: it's checked against boarding passes.
  const lockedName = current?.terms_accepted_at && current.full_name?.trim() ? current.full_name : null;
  if ((!lockedName && !fullName) || (!lockedGender && !GENDERS.includes(gender))) back("1");
  if (!current?.terms_accepted_at && formData.get("terms") !== "on") back("terms");

  const patch = { ...(lockedName ? {} : { full_name: fullName }), ...(lockedGender ? {} : { gender }) };
  if (Object.keys(patch).length) {
    const { error } = await supabase.from("profiles").update(patch).eq("id", user.id);
    if (error) back("1");
  }
  if (!current?.terms_accepted_at) {
    const { error: termsError } = await supabase.rpc("accept_terms");
    if (termsError) back("1");
    await creditAd(user.id);
  }
  redirect(safeNext(next));
}

/** Sign-up finished: if they came from a tagged ad link, save which ad, for the admin page. */
async function creditAd(userId: string) {
  const store = await cookies();
  const ad = decodeAdSource(store.get(AD_COOKIE)?.value);
  if (!ad) return;
  store.delete(AD_COOKIE);
  // Never blocks sign-up: if the table isn't there yet (SQL not run), the visit just isn't credited.
  const { error } = await createServiceClient().from("signup_sources").upsert({ user_id: userId, ...ad }, { onConflict: "user_id", ignoreDuplicates: true });
  if (error && error.code !== "42P01" && error.code !== "PGRST205") await logError("[profile] couldn't save which ad brought this sign-up:", error.message);
}

export async function signOut() {
  const { supabase } = await requireUser();
  await supabase.auth.signOut();
  redirect("/");
}

/**
 * Deletes the rider's account: open requests and rides are cancelled first so the
 * other riders' trips go back into matching, then photos, then the login itself,
 * which removes the profile, trips and chats with it.
 */
export async function deleteAccount(formData: FormData) {
  const { supabase, user } = await requireUser();
  if (formData.get("confirm") !== "on") redirect("/profile?error=confirm#delete");

  const { data: profile } = await supabase.from("profiles").select("paused").eq("id", user.id).single();
  // Keeps a reported rider from wiping the report by deleting the account.
  if (profile?.paused) redirect("/profile?error=paused#delete");

  const { data: requests } = await supabase
    .from("match_requests")
    .select("id")
    .in("status", ["pending", "accepted", "confirmed"]);
  for (const r of requests ?? []) await supabase.rpc("cancel_match", { p_request_id: r.id });
  after(deliverPending);

  const admin = createServiceClient();
  await keepDeletionRecord(admin, user.id, user.email);
  const { data: files } = await admin.storage.from("avatars").list(user.id, { limit: 100 });
  if (files?.length) await admin.storage.from("avatars").remove(files.map((f) => `${user.id}/${f.name}`));

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    await logError("[profile] deleteUser failed:", error.message);
    redirect("/profile?error=delete#delete");
  }
  await supabase.auth.signOut();
  redirect("/?deleted=1");
}

/**
 * Keeps a minimal record (number, email, name, dates, reports) for 180 days after an account is
 * deleted, as India's IT Rules ask. Never blocks the deletion: a failure is logged instead.
 */
async function keepDeletionRecord(admin: ReturnType<typeof createServiceClient>, userId: string, email?: string) {
  try {
    const [{ data: profile }, { data: phoneLogin }, { data: login }, { count: reports }] = await Promise.all([
      admin.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
      admin.from("phone_logins").select("phone").eq("user_id", userId).maybeSingle(),
      admin.auth.admin.getUserById(userId),
      admin.from("reports").select("id", { count: "exact", head: true }).eq("reported_id", userId),
    ]);
    const { error } = await admin.from("deleted_accounts").insert({
      user_id: userId,
      phone: phoneLogin?.phone ?? null,
      email: email ?? null,
      full_name: profile?.full_name ?? null,
      signed_up_at: login.user?.created_at ?? null,
      reports_against: reports ?? 0,
    });
    if (error) await logError("[profile] couldn't keep the deletion record:", error.message);
  } catch (e) {
    await logError("[profile] couldn't keep the deletion record:", e instanceof Error ? e.message : String(e));
  }
}

/**
 * Adds a mobile number to an account made with Google, once the rider proves it with an SMS code,
 * so logging in with that number reaches this same account. If the number already has its own
 * Airbuddy account with nothing in it, that empty account is removed; one with trips is left alone.
 */
export async function verifyAddPhone(formData: FormData): Promise<{ error: string }> {
  const { supabase, user } = await requireUser();
  const checked = await redeemPhoneCode(String(formData.get("requestId") ?? ""), String(formData.get("code") ?? ""));
  if ("error" in checked) return checked;
  const admin = createServiceClient();

  const { data: mine } = await admin.from("phone_logins").select("phone").eq("user_id", user.id).maybeSingle();
  if (mine && mine.phone !== checked.phone) return { error: "Your account already has a mobile number." };

  if (!mine) {
    const { data: owner } = await admin.from("phone_logins").select("user_id").eq("phone", checked.phone).maybeSingle();
    if (owner) {
      const [{ count: trips }, { data: other }] = await Promise.all([
        admin.from("trips").select("id", { count: "exact", head: true }).eq("user_id", owner.user_id),
        admin.from("profiles").select("paused").eq("id", owner.user_id).maybeSingle(),
      ]);
      if ((trips ?? 0) > 0 || other?.paused) {
        return {
          error:
            "This number already has its own Airbuddy account with trips in it. To keep just one account, log in with the number, delete that account from Profile, then add the number here again.",
        };
      }
      // The rider just proved the number is theirs, and that account has nothing in it.
      const { data: files } = await admin.storage.from("avatars").list(owner.user_id, { limit: 100 });
      if (files?.length) await admin.storage.from("avatars").remove(files.map((f) => `${owner.user_id}/${f.name}`));
      const { error } = await admin.auth.admin.deleteUser(owner.user_id);
      if (error) {
        await logError("[profile] Couldn't remove the empty phone account:", error.message);
        return { error: "Couldn't add the number. Try again." };
      }
    }
    const { error } = await admin.from("phone_logins").insert({ phone: checked.phone, user_id: user.id });
    if (error) {
      await logError("[profile] Couldn't save the added number:", error.message);
      return { error: "Couldn't add the number. Try again." };
    }
  }

  await admin.auth.admin.updateUserById(user.id, { user_metadata: { phone: `+91${checked.phone}` } });
  // Picks up the number in the login token right away.
  await supabase.auth.refreshSession();
  redirect("/profile?added=phone");
}
