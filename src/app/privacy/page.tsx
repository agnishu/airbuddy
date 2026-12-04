import Link from "next/link";
import { Prose } from "@/components/Prose";

export const metadata = { title: "Privacy · Airbuddy" };

// Linked from the landing page and from the Google Play listing. Keep it in line with the Play
// Console "Data safety" form when either changes.
export default function PrivacyPage() {
  const supportEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL;
  return (
    <Prose title="Privacy">
      <p className="text-xs text-slate-500">Last updated 3 December 2026</p>
      <p>
        Airbuddy helps solo travellers share a cab to or from the airport. This policy covers the website airbuddy.co.in and the
        Airbuddy Android app, which opens the same website and collects nothing extra.
      </p>
      <h2>What we collect</h2>
      <p>
        Your mobile number (if you log in with it) or your name, photo and email (if you use Google sign-in); the name, profile
        photo and gender you give when you set up your profile; and for each trip, your flight, pickup or drop address, the time
        you want to travel, how many people and bags are with you, and your chats with other riders.
      </p>
      <p>
        If you tap Use my current location, your phone shares its location once so we can fill in your address. We don&apos;t track
        your location in the background.
      </p>
      <p>
        If you verify a boarding pass, your phone reads its barcode and sends us only the barcode text (name, flight, date and
        airports). We check it against your profile and trip, keep only whether it matched, and discard the rest. The photo or PDF
        never leaves your phone.
      </p>
      <p>
        If you turn on alerts, we store your browser&apos;s notification address so we can tell you about matches and messages. To
        stop abuse, we keep records of login code requests (the number and network address) for 7 days, and error logs for 30
        days.
      </p>
      <h2>Why we use it</h2>
      <p>
        Only to run Airbuddy: to log you in, find riders near you with similar times, let you chat and agree a ride, send you
        alerts, keep riders safe, and fix problems. We don&apos;t show ads and we don&apos;t sell your data.
      </p>
      <h2>What other riders see</h2>
      <p>
        Only your first name, photo, the area you&apos;re in, a rough distance (under 1 km, 1 to 2 km or 2 to 5 km) and how far apart your
        times are, and whether your boarding pass is verified. Never your address, email, phone number or gender.
      </p>
      <h2>How long we keep it</h2>
      <p>
        Trips and chats are deleted 7 days after you travel, except those linked to a safety report. Your profile stays until you
        delete your account.
      </p>
      <h2>Deleting your account</h2>
      <p>
        You can delete your account at any time under Profile, Delete my account. That removes your data straight away, and any
        copies in our backups are gone within 30 days.{" "}
        <Link href="/delete-account" className="underline">
          How to delete your account
        </Link>
        .
      </p>
      <h2>Who we share it with</h2>
      <p>
        Our service providers only, to run the service: Supabase (database, in India), Vercel (hosting), Google (sign-in and
        address search), Message Central (sends login codes by SMS), Cloudflare (bot check on login) and our flight data provider.
        We may also share data when the law requires it.
      </p>
      <h2>Security</h2>
      <p>
        Data is encrypted in transit and stored with access limited to what each part of the service needs. Riders see each
        other only through the app.
      </p>
      <h2>Age</h2>
      <p>Airbuddy is for adults only. You must be 18 or older to use it.</p>
      <h2>Your rights and contact</h2>
      <p>
        You can see and correct your profile in the app, and ask us for a copy of your data, a correction, or deletion.
        {supportEmail ? (
          <>
            {" "}
            For any privacy question or complaint, email{" "}
            <a href={`mailto:${supportEmail}`} className="font-medium text-sky-700 underline">
              {supportEmail}
            </a>
            . We reply within 7 days.
          </>
        ) : null}
      </p>
      <p>We&apos;ll update this page if anything changes, and tell you in the app about important changes.</p>
    </Prose>
  );
}
