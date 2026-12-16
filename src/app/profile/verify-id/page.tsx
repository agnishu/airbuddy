import Link from "next/link";
import { after } from "next/server";
import { Header } from "@/components/Header";
import { IdVerifiedBadge } from "@/components/IdVerify";
import { digilockerDetails, digilockerStatus, EkycError } from "@/lib/ekyc";
import { logError } from "@/lib/errorLog";
import { changeNote } from "@/lib/idCheck";
import { deliverPending } from "@/lib/push";
import { createServiceClient, requireUser } from "@/lib/supabase/server";
import { startIdCheck } from "./actions";
import { PendingButton } from "@/components/PendingButton";

export const dynamic = "force-dynamic";

const startErrors: Record<string, string> = {
  busy: "ID checks are paused for now because we've reached this month's limit. Please try again next month.",
  tries: "You've used today's tries. Please try again tomorrow.",
  setup: "ID checks aren't working right now. We've been told and will fix it soon.",
  service: "Couldn't open DigiLocker. Please try again in a minute.",
};

type Outcome =
  | { kind: "verified"; note: string | null; cancelled: number }
  | { kind: "already" }
  | { kind: "pending"; text?: string }
  | { kind: "stopped"; text: string }
  | { kind: "none" };

function safeBack(back: unknown) {
  return typeof back === "string" && back.startsWith("/") && !back.startsWith("//") ? back : "/profile";
}

/** Where DigiLocker sends the rider back to. Finishes the check and shows the result. */
export default async function VerifyIdPage({ searchParams }: PageProps<"/profile/verify-id">) {
  const { error, back: backParam } = await searchParams;
  const back = safeBack(backParam);
  const { user } = await requireUser();
  const admin = createServiceClient();

  let outcome: Outcome;
  const { data: profile } = await admin.from("profiles").select("id_verified_at").eq("id", user.id).single();
  const check = await latestCheck(admin, user.id);

  if (profile?.id_verified_at) outcome = { kind: "already" };
  else if (typeof error === "string" || !check?.reference_id) outcome = { kind: "none" };
  else outcome = await finish(admin, user.id, check.id, check.reference_id);

  const startError = typeof error === "string" ? (startErrors[error] ?? startErrors.service) : null;
  const backLabel = back.startsWith("/trips/") ? "Back to your trip" : "Back to your profile";

  return (
    <>
      <Header title="Verify your ID" back={back} />
      <main className="flex-1 space-y-4 px-4 py-6">
        {(outcome.kind === "verified" || outcome.kind === "already") && (
          <div className="card space-y-3">
            <IdVerifiedBadge />
            <p className="font-semibold">{outcome.kind === "verified" ? "You're ID verified" : "Your ID is already verified"}</p>
            {outcome.kind === "verified" && outcome.note && <p className="text-sm text-slate-700">{outcome.note}</p>}
            {outcome.kind === "verified" && outcome.cancelled > 0 && (
              <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                Because your gender changed, {outcome.cancelled === 1 ? "a request or ride" : `${outcome.cancelled} requests or rides`} that
                used same-gender matching no longer fit and {outcome.cancelled === 1 ? "was" : "were"} cancelled. Your trips are back in
                matching.
              </p>
            )}
            <p className="text-sm text-slate-600">
              Other riders now see an ID verified badge on your match card and in chat. You don&apos;t need to do this again, and your name
              and gender can&apos;t be changed now.
            </p>
          </div>
        )}

        {outcome.kind === "pending" && (
          <div className="card space-y-3">
            <p className="font-semibold">Waiting for DigiLocker</p>
            <p className="text-sm text-slate-600">
              {outcome.text ??
                "DigiLocker hasn't told us you allowed access yet. If you finished there, wait a few seconds and check again."}
            </p>
            <Link href={`/profile/verify-id?back=${encodeURIComponent(back)}`} className="btn-primary w-full">
              Check again
            </Link>
          </div>
        )}

        {outcome.kind === "stopped" && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{outcome.text}</p>}
        {startError && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{startError}</p>}

        {(outcome.kind === "stopped" || outcome.kind === "none" || outcome.kind === "pending") && (
          <form action={startIdCheck}>
            <input type="hidden" name="back" value={back} />
            <PendingButton className={outcome.kind === "pending" ? "btn-secondary w-full" : "btn-primary w-full"}>
              {outcome.kind === "none" && !startError ? "Verify with DigiLocker" : "Start again"}
            </PendingButton>
          </form>
        )}

        <Link href={back} className="btn-secondary w-full">
          {backLabel}
        </Link>
      </main>
    </>
  );
}

async function finish(admin: ReturnType<typeof createServiceClient>, userId: string, checkId: string, reference: string): Promise<Outcome> {
  const end = (status: string) => admin.from("id_checks").update({ status, finished_at: new Date().toISOString() }).eq("id", checkId).eq("status", "started");
  try {
    const status = await digilockerStatus(reference);
    if (status === "PENDING") return { kind: "pending" };
    if (status === "DENIED") {
      await end("denied");
      return { kind: "stopped", text: "You didn't allow access on DigiLocker, so your ID wasn't verified. That's fine: it's optional." };
    }
    if (status === "EXPIRED") {
      await end("expired");
      return { kind: "stopped", text: "The DigiLocker link ran out of time. Start again if you'd like to verify." };
    }

    const details = await digilockerDetails(reference);
    const { data, error } = await admin.rpc("apply_id_verification", { p_user: userId, p_name: details.name, p_gender: details.gender });
    if (error) {
      await logError("[ekyc] couldn't save the verification:", error.message);
      return { kind: "stopped", text: "Your ID was checked but we couldn't save it. Please contact us." };
    }
    await end("verified");
    const result = data as { name_changed: boolean; gender_changed: boolean; cancelled: number };
    // Cancelled rides alert the other riders.
    if (result.cancelled > 0) after(deliverPending);
    return {
      kind: "verified",
      note: changeNote({ name: details.name, gender: details.gender, nameChanged: result.name_changed, genderChanged: result.gender_changed }),
      cancelled: result.cancelled,
    };
  } catch (e) {
    if (e instanceof EkycError && /couldn't read/.test(e.message)) {
      await end("failed");
      return { kind: "stopped", text: "We couldn't read the name and gender from your ID. Please contact us." };
    }
    if (!(e instanceof EkycError)) await logError("[ekyc] finishing the check failed:", e instanceof Error ? e.message : String(e));
    return { kind: "pending", text: "Couldn't reach the ID check service. Wait a minute, then check again." };
  }
}

/** The rider's DigiLocker check started in the last 2 hours and not yet finished, if any. */
async function latestCheck(admin: ReturnType<typeof createServiceClient>, userId: string) {
  const { data } = await admin
    .from("id_checks")
    .select("id, reference_id")
    .eq("user_id", userId)
    .eq("status", "started")
    .gte("created_at", new Date(Date.now() - 2 * 3_600_000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string; reference_id: string | null }>();
  return data;
}
