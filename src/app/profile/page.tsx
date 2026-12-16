import Link from "next/link";
import { Header } from "@/components/Header";
import {
  NotificationsSetting,
  SignOutButton,
} from "@/components/Notifications";
import { isAdminLogin } from "@/lib/admin";
import { isProfileComplete, maskPhone, PROFILE_FIELDS } from "@/lib/profile";
import { createServiceClient, requireUser } from "@/lib/supabase/server";
import { PhoneLogin } from "@/app/login/PhoneLogin";
import { deleteAccount, saveProfile, signOut, verifyAddPhone } from "./actions";
import { LinkGoogle } from "./LinkGoogle";
import { IdVerifiedBadge, IdVerifyCard } from "@/components/IdVerify";
import { ekycConfigured } from "@/lib/ekyc";
import { startIdCheck } from "./verify-id/actions";
import { PhotoWithNote } from "./PhotoWithNote";
import { ProfileSetup } from "./ProfileSetup";
import { RatingLine } from "@/components/Ratings";
import { MIN_RATINGS_SHOWN, type RatingStats } from "@/lib/ratings";
import { PendingButton } from "@/components/PendingButton";

const genders = [
  { value: "female", label: "Woman" },
  { value: "male", label: "Man" },
  { value: "other", label: "Non-binary or other" },
];

const errors: Record<string, string> = {
  terms:
    "Please confirm you're 18 or older and agree to the Terms and Privacy Policy.",
  confirm: "Tick the box to confirm you want to delete your account.",
  paused:
    "Your account is paused while we review a report, so it can't be deleted right now. Contact us and we'll help.",
  delete: "Couldn't delete your account. Please try again.",
  google_taken:
    "That Google account already has its own Airbuddy account. To keep just one, log in with Google, delete that account from Profile, then link Google here again.",
  google_link: "Couldn't link Google. Please try again.",
};

const added: Record<string, string> = {
  phone: "Mobile number added. You can now log in with it or with Google.",
  google: "Google linked. You can now log in with Google or your mobile number.",
};

/** How the rider logged in, so people with two accounts know which one they're on. */
function loginMethod(user: {
  email?: string;
  user_metadata?: Record<string, unknown>;
  app_metadata?: Record<string, unknown>;
}) {
  const phone = user.user_metadata?.phone;
  if (typeof phone === "string" && phone)
    return `your mobile number ${maskPhone(phone)}`;
  if (user.app_metadata?.provider === "google" && user.email)
    return `Google (${user.email})`;
  return user.email ?? "your account";
}

export default async function ProfilePage({
  searchParams,
}: PageProps<"/profile">) {
  const { next, error, added: addedWhat } = await searchParams;
  const { supabase, user } = await requireUser();
  const { data: profile } = await supabase
    .from("profiles")
    .select(PROFILE_FIELDS)
    .eq("id", user.id)
    .single();
  const complete = isProfileComplete(profile);
  // Ways to log in to this one account: a mobile number and/or Google.
  const [{ data: phoneLogin }, { data: identities }, { data: idCheck }, { data: myRatings }] = complete
    ? await Promise.all([
        createServiceClient().from("phone_logins").select("phone").eq("user_id", user.id).maybeSingle(),
        supabase.auth.getUserIdentities(),
        // Fails quietly (no badge, no card) until the 2026-12-08 ID verification SQL is run.
        supabase.from("profiles").select("id_verified_at").eq("id", user.id).maybeSingle<{ id_verified_at: string | null }>(),
        // Missing until the 2026-12-10 ratings SQL is run; then the section is hidden.
        supabase.rpc("my_rating_stats"),
      ])
    : [{ data: null }, { data: null }, { data: null }, { data: null }];
  const ratingStats = (myRatings ?? null) as RatingStats | null;
  const idVerified = Boolean(idCheck?.id_verified_at);
  // Accounts made with a phone number always log in with it, even before the number was stored separately.
  const metaPhone = typeof user.user_metadata?.phone === "string" ? user.user_metadata.phone : null;
  const phone = phoneLogin?.phone ?? metaPhone;
  const google = identities?.identities.find((i) => i.provider === "google");
  const googleEmail = typeof google?.identity_data?.email === "string" ? google.identity_data.email : null;
  const notice = typeof addedWhat === "string" ? (added[addedWhat] ?? null) : null;
  const supportEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL;
  const message =
    typeof error === "string"
      ? (errors[error] ?? "Please enter your name and choose an option below.")
      : null;

  const notices = (
    <>
      {notice && (
        <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </p>
      )}
      {message && (
        <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {message}
        </p>
      )}
    </>
  );

  return (
    <>
      <Header
        title={complete ? "Your profile" : "Set up your profile"}
        back={complete ? "/trips" : undefined}
        profileLink={false}
      />
      <main className="flex-1 space-y-6 px-4 py-6">
        {!complete &&
          (profile?.terms_accepted_at && !profile?.gender ? (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              We&apos;ve removed &quot;Prefer not to say&quot;, because riders
              who chose it couldn&apos;t be matched with anyone using
              same-gender rides. Please choose your gender to keep finding
              ride buddies. It&apos;s never shown to other riders.
            </p>
          ) : (
            <p className="text-sm text-slate-600">
              One quick step before you find a ride buddy. Your first name and
              photo help the other rider spot you at the pickup point.
            </p>
          ))}

        {complete ? (
          <>
            <PhotoWithNote userId={user.id} initialUrl={profile?.photo_url ?? null} />
            {notices}
          </>
        ) : (
          <ProfileSetup
            userId={user.id}
            initialPhotoUrl={profile?.photo_url ?? null}
            initialName={profile?.full_name ?? ""}
            lockedGender={profile?.gender ?? null}
            needsTerms={!profile?.terms_accepted_at}
            next={typeof next === "string" ? next : "/trips"}
            genders={genders}
            action={saveProfile}
          >
            {notices}
          </ProfileSetup>
        )}

        {complete ? (
          <section className="space-y-3">
            <div>
              <p className="label">Name</p>
              <p className="card py-3">{profile?.full_name}</p>
            </div>
            <div>
              <p className="label">Gender</p>
              <p className="card py-3">
                {genders.find((g) => g.value === profile?.gender)?.label ??
                  profile?.gender}
              </p>
            </div>
            {idVerified ? (
              <p className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
                <IdVerifiedBadge />
                Your name and gender come from your ID (DigiLocker).
              </p>
            ) : (
              <p className="text-sm text-slate-500">
                Your name is checked against your boarding pass and your gender is
                used only for same-gender matching, so neither can be changed.
                Other riders see only your first name. Contact us if something is
                wrong.
              </p>
            )}
          </section>
        ) : null}

        {complete && ratingStats && (
          <section id="ratings" className="space-y-2">
            <p className="label">Your ratings</p>
            <div className="card space-y-1 py-3 text-sm">
              {ratingStats.rides >= MIN_RATINGS_SHOWN ? (
                <>
                  <RatingLine stats={ratingStats} />
                  <p className="text-slate-500">Riders you match with see this.</p>
                </>
              ) : (
                <p className="text-slate-600">
                  After {MIN_RATINGS_SHOWN} rated rides, riders you match with see how many rides you&apos;ve shared and your 👍 count.
                  {ratingStats.rides === 1 ? " You have 1 so far." : ""}
                </p>
              )}
            </div>
          </section>
        )}

        {complete && idCheck && !idVerified && ekycConfigured() ? (
          <section id="verify-id">
            <IdVerifyCard action={startIdCheck} back="/profile" />
          </section>
        ) : null}

        {complete && (
          <section id="logins" className="space-y-3 border-t border-slate-200 pt-6">
            <div>
              <h2 className="font-semibold">Ways to log in</h2>
              <p className="mt-1 text-sm text-slate-500">
                Add both so you always reach this same account, with your trips and chats.
              </p>
            </div>
            <div className="card flex items-center justify-between gap-3 py-3 text-sm">
              <span>
                <span className="block font-medium">Mobile number</span>
                <span className="block text-slate-600">
                  {phone ? maskPhone(phone) : "Not added"}
                </span>
              </span>
              {phone && <span className="text-emerald-700" aria-label="Added">✓</span>}
            </div>
            {!phone && (
              <div className="card space-y-2">
                <p className="text-sm text-slate-600">
                  We&apos;ll text you a code to check it&apos;s yours. Your number is never shown to other riders.
                </p>
                <PhoneLogin
                  next="/profile"
                  siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
                  verifyAction={verifyAddPhone}
                  label="Add your mobile number"
                />
              </div>
            )}
            <div className="card flex items-center justify-between gap-3 py-3 text-sm">
              <span>
                <span className="block font-medium">Google</span>
                <span className="block text-slate-600">{google ? (googleEmail ?? "Linked") : "Not linked"}</span>
              </span>
              {google && <span className="text-emerald-700" aria-label="Linked">✓</span>}
            </div>
            {!google && <LinkGoogle />}
          </section>
        )}

        {complete && (
          <div className="space-y-3 border-t border-slate-200 pt-6">
            <NotificationsSetting />
            <SignOutButton signOut={signOut} />
          </div>
        )}

        {!complete && (
          <div className="space-y-2 border-t border-slate-200 pt-6 text-sm text-slate-500">
            <p>Logged in with {loginMethod(user)}. Wrong account?</p>
            <SignOutButton signOut={signOut} />
          </div>
        )}

        {complete && (
          <Link href="/feedback?from=/profile" className="card flex items-center justify-between gap-3 text-sm">
            <span>
              <span className="block font-medium">Report a problem or idea</span>
              <span className="mt-1 block text-slate-600">Tell us what isn&apos;t working or what you&apos;d like next.</span>
            </span>
            <span className="text-sky-700" aria-hidden>
              ›
            </span>
          </Link>
        )}

        {isAdminLogin({ email: user.email, phone: phoneLogin?.phone ?? null }, process.env.ADMIN_LOGINS) && (
          <Link href="/admin" className="btn-secondary w-full">
            Admin dashboard
          </Link>
        )}

        {supportEmail && (
          <div className="card text-sm">
            <p className="font-medium">Need help?</p>
            <p className="mt-1 text-slate-600">
              Email us at{" "}
              <a
                href={`mailto:${supportEmail}`}
                className="font-medium text-sky-700 underline"
              >
                {supportEmail}
              </a>{" "}
              and we&apos;ll get back to you.
            </p>
          </div>
        )}

        {complete && (
          <details
            id="delete"
            className="rounded-xl border border-slate-200 p-4"
            open={
              error === "confirm" || error === "paused" || error === "delete"
            }
          >
            <summary className="cursor-pointer text-sm font-medium text-red-700">
              Delete my account
            </summary>
            <form action={deleteAccount} className="mt-3 space-y-3">
              <p className="text-sm text-slate-600">
                This removes your profile, photo, trips and chats, and cancels
                any ride you&apos;ve agreed. It can&apos;t be undone. You can
                sign up again later with the same number or Google account.
              </p>
              <label className="flex items-start gap-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  name="confirm"
                  required
                  className="mt-0.5 h-5 w-5 shrink-0 accent-red-700"
                />
                Yes, delete my account and everything in it.
              </label>
              <PendingButton className="btn w-full bg-red-700 text-white" pendingLabel="Deleting…">
                Delete my account
              </PendingButton>
            </form>
          </details>
        )}
      </main>
    </>
  );
}
