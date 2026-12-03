"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { deliverPending } from "@/lib/push";
import { createServiceClient, requireUser } from "@/lib/supabase/server";
import { logError } from "@/lib/errorLog";

const GENDERS = ["female", "male", "other", "undisclosed"];

function safeNext(next: string) {
  return next.startsWith("/") && !next.startsWith("//") ? next : "/trips";
}

export async function saveProfile(formData: FormData) {
  const { supabase, user } = await requireUser();
  const fullName = String(formData.get("full_name") ?? "").trim().slice(0, 80);
  const gender = String(formData.get("gender") ?? "");
  const next = String(formData.get("next") ?? "/trips");
  const back = (error: string) => redirect(`/profile?error=${error}&next=${encodeURIComponent(next)}`);
  const { data: current } = await supabase.from("profiles").select("photo_url, terms_accepted_at, gender, full_name").eq("id", user.id).single();
  // Gender is chosen once and then locked (the database enforces this too).
  const lockedGender = current?.gender ?? null;
  // So is the name, once the profile is set up: it's checked against boarding passes.
  const lockedName = current?.terms_accepted_at && current.full_name?.trim() ? current.full_name : null;
  if ((!lockedName && !fullName) || (!lockedGender && !GENDERS.includes(gender))) back("1");
  if (!current?.photo_url) back("photo");
  if (!current?.terms_accepted_at && formData.get("terms") !== "on") back("terms");

  const patch = { ...(lockedName ? {} : { full_name: fullName }), ...(lockedGender ? {} : { gender }) };
  if (Object.keys(patch).length) {
    const { error } = await supabase.from("profiles").update(patch).eq("id", user.id);
    if (error) back("1");
  }
  if (!current?.terms_accepted_at) {
    const { error: termsError } = await supabase.rpc("accept_terms");
    if (termsError) back("1");
  }
  redirect(safeNext(next));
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
