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
import { PhotoUpload } from "./PhotoUpload";

const genders = [
  { value: "female", label: "Woman" },
  { value: "male", label: "Man" },
  { value: "other", label: "Non-binary or other" },
  { value: "undisclosed", label: "Prefer not to say" },
];

const errors: Record<string, string> = {
  photo: "Please add a photo so your match can recognise you.",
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
  const [{ data: phoneLogin }, { data: identities }] = complete
    ? await Promise.all([
        createServiceClient().from("phone_logins").select("phone").eq("user_id", user.id).maybeSingle(),
        supabase.auth.getUserIdentities(),
      ])
    : [{ data: null }, { data: null }];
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

  return (
    <>
      <Header
        title={complete ? "Your profile" : "Set up your profile"}
        back={complete ? "/trips" : undefined}
        profileLink={false}
      />
      <main className="flex-1 space-y-6 px-4 py-6">
        {!complete && (
          <p className="text-sm text-slate-600">
            One quick step before you find a ride buddy. Your photo and first
            name help the other rider spot you at the pickup point.
          </p>
        )}

        <PhotoUpload userId={user.id} initialUrl={profile?.photo_url ?? null} />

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
            <p className="text-sm text-slate-500">
              Your name is checked against your boarding pass and your gender is
              used only for same-gender matching, so neither can be changed.
              Other riders see only your first name. Contact us if something is
              wrong.
            </p>
          </section>
        ) : (
          <form action={saveProfile} className="space-y-5">
            <input
              type="hidden"
              name="next"
              value={typeof next === "string" ? next : "/trips"}
            />
            <div>
              <label className="label" htmlFor="full_name">
                Name
              </label>
              <input
                id="full_name"
                name="full_name"
                className="field"
                defaultValue={profile?.full_name ?? ""}
                required
                maxLength={80}
                autoComplete="name"
              />
              <p className="mt-1 text-sm text-slate-500">
                As on your boarding pass. Riders see only your first name. You
                can&apos;t change it later.
              </p>
            </div>
            {profile?.gender ? (
              <div>
                <p className="label">Gender</p>
                <p className="card py-3">
                  {genders.find((g) => g.value === profile.gender)?.label ??
                    profile.gender}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Used only for same-gender matching and never shown to other
                  riders. It can&apos;t be changed once set; contact us if
                  it&apos;s wrong.
                </p>
              </div>
            ) : (
              <fieldset>
                <legend className="label">Gender</legend>
                <p className="mb-2 text-sm text-slate-500">
                  Only used for same-gender matching and never shown. You
                  can&apos;t change it later.
                </p>
                <div className="space-y-2">
                  {genders.map((g) => (
                    <label
                      key={g.value}
                      className="card flex items-center gap-3 py-3"
                    >
                      <input
                        type="radio"
                        name="gender"
                        value={g.value}
                        required
                        className="h-5 w-5 accent-sky-700"
                      />
                      {g.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {!profile?.terms_accepted_at && (
              <label className="flex items-start gap-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  name="terms"
                  required
                  className="mt-0.5 h-5 w-5 shrink-0 accent-sky-700"
                />
                <span>
                  I&apos;m 18 or older and I agree to the{" "}
                  <Link
                    href="/terms"
                    className="font-medium text-sky-700 underline"
                    target="_blank"
                  >
                    Terms
                  </Link>{" "}
                  and{" "}
                  <Link
                    href="/privacy"
                    className="font-medium text-sky-700 underline"
                    target="_blank"
                  >
                    Privacy Policy
                  </Link>
                  . I understand riders are strangers, and I decide for myself who I share a ride with.
                </span>
              </label>
            )}
            <button className="btn-primary w-full">Continue</button>
          </form>
        )}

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

        {isAdminLogin(user, process.env.ADMIN_LOGINS) && (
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
              <button className="w-full rounded-xl bg-red-700 px-4 py-3 font-semibold text-white">
                Delete my account
              </button>
            </form>
          </details>
        )}
      </main>
    </>
  );
}
