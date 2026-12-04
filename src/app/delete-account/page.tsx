import Link from "next/link";
import { Prose } from "@/components/Prose";

export const metadata = { title: "Delete your account · Airbuddy" };

// Public page that Google Play links to as the app's account-deletion URL. It must work for people
// who are signed out or no longer have the app installed.
export default function DeleteAccountPage() {
  const supportEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL;
  return (
    <Prose title="Delete your account">
      <p>
        You can delete your Airbuddy account and its data at any time, from the app or the website. Both use the same account.
      </p>
      <h2>Delete it yourself</h2>
      <ol className="list-decimal space-y-1 pl-5">
        <li>
          Open the Airbuddy app, or go to{" "}
          <Link href="/profile#delete" className="font-medium text-sky-700 underline">
            airbuddy.co.in/profile
          </Link>
          , and log in.
        </li>
        <li>Open Profile and scroll to the bottom.</li>
        <li>Tap Delete my account, tick the box, and tap Delete my account again.</li>
      </ol>
      <h2>Can&apos;t log in?</h2>
      <p>
        {supportEmail ? (
          <>
            Email{" "}
            <a href={`mailto:${supportEmail}?subject=Delete%20my%20Airbuddy%20account`} className="font-medium text-sky-700 underline">
              {supportEmail}
            </a>{" "}
            from the email on your account, or tell us the mobile number you log in with.
          </>
        ) : (
          <>Contact us with the mobile number or Google email you log in with.</>
        )}{" "}
        We&apos;ll confirm it&apos;s you and delete the account within 7 days.
      </p>
      <h2>What gets deleted</h2>
      <p>
        Straight away: your profile, name, photo, gender, mobile number or Google email, trips, ride requests, chats, reports,
        alert subscriptions and boarding pass checks. Any ride you&apos;ve agreed is cancelled and the other rider is told.
      </p>
      <h2>What we keep, and for how long</h2>
      <p>
        Nothing that stays linked to you. Copies in our database backups are gone within 30 days, records of login code requests
        within 7 days, and error logs within 30 days. If your account is paused while we look into a report about you, you can
        delete it once the review is finished.
      </p>
      <p>
        See our{" "}
        <Link href="/privacy" className="underline">
          privacy policy
        </Link>{" "}
        for more.
      </p>
    </Prose>
  );
}
