import Link from "next/link";
import { ContactEmail } from "@/components/ContactEmail";
import { Prose } from "@/components/Prose";
import { LEGAL_UPDATED } from "@/lib/legal";

export const metadata = { title: "Privacy · Airbuddy" };

// Written as the notice India's Digital Personal Data Protection Act, 2023 asks for: what we collect,
// why, for how long, who we share it with, and how to use your rights. Keep it in step with the code.
export default function PrivacyPage() {
  return (
    <Prose title="Privacy">
      <p className="text-xs text-slate-500">Last updated {LEGAL_UPDATED}</p>
      <p>
        Airbuddy (airbuddy.co.in) helps solo travellers find someone to share a cab with to or from the airport. This page explains what
        personal data we collect, why, how long we keep it, and your rights. By creating an account you agree to us using your data
        as described here. You can withdraw that agreement at any time by deleting your account.
      </p>

      <h2>What we collect and why</h2>
      <ul className="list-disc space-y-2 pl-5">
        <li>
          <strong>Mobile number or Google account</strong> (name, email, photo): to log you in and keep one account per person.
        </li>
        <li>
          <strong>Name, profile photo and gender</strong>: so riders can recognise each other at pickup, and for same-gender matching.
        </li>
        <li>
          <strong>Trips</strong>: flight, date, airport, pickup or drop address, time, and how many people and bags. Used to find riders
          near you at a similar time.
        </li>
        <li>
          <strong>Chats</strong> with riders you match with: to agree and book a shared ride, and to look into safety reports.
        </li>
        <li>
          <strong>Your location, once</strong>, only when you tap Use my current location, to fill in your address. We never track you in
          the background.
        </li>
        <li>
          <strong>Boarding pass barcode text</strong> (name, flight, date, airports), only if you verify a pass. We check it against your
          trip, keep only whether it matched, and discard the rest. The image never leaves your phone.
        </li>
        <li>
          <strong>Your ID, only if you choose to verify it</strong> through DigiLocker. With your consent on DigiLocker, our ID check
          provider passes us the details on your Aadhaar. We use your name and gender from it, which replace the ones on your profile,
          and keep only the date you were verified. We never store your Aadhaar number, date of birth, address, photo or the document.
        </li>
        <li>
          <strong>Ride ratings</strong> you give and get after a shared ride: whether you shared it, thumbs up or down, tags and an
          optional note. Notes are read only by Airbuddy, to keep rides reliable and safe.
        </li>
        <li>
          <strong>Alerts</strong>: your browser&apos;s notification address, if you turn alerts on.
        </li>
        <li>
          <strong>Security records</strong>: login code requests (number and network address), error logs, and reports you make or
          receive, to stop abuse and keep riders safe.
        </li>
        <li>
          <strong>Page visit counts</strong>: which pages are opened, with rough country, device and browser type, through Vercel Web
          Analytics. It uses no cookies and doesn&apos;t identify you.
        </li>
        <li>
          <strong>Which ad brought you</strong>: if you arrive from one of our ads, a cookie keeps the ad&apos;s campaign tags (not who you
          are) for 30 days, and if you sign up we save those tags with your account so we know which ads work. They are deleted with
          your account.
        </li>
      </ul>
      <p>We don&apos;t show ads inside Airbuddy, and we never sell your data.</p>

      <h2>What other riders see</h2>
      <p>
        Only your first name, photo, area, a rough distance (under 1 km, 1 to 2 km, 2 to 5 km, or about how many km for the closest
        riders up to 20 km away, worked out from a rounded location),
        how far apart your times are, your party size, whether your boarding pass and ID are verified, and, once you have 2 or more
        ratings, how many rides you&apos;ve shared, your thumbs-up count and top tags (never who rated you, or any notes). Never your address, surname, phone
        number, email or gender.
      </p>
      <p>
        If you send someone an &quot;Invite a ride buddy&quot; link, anyone who opens that link sees your first name, the airport, your
        area and when you leave. The link stops showing your trip once it is cancelled, taken or over.
      </p>

      <h2>How long we keep it</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Trips and chats: deleted 7 days after you travel, unless linked to a safety report.</li>
        <li>Login code records: 7 days. Error logs: 30 days. Usage counts: up to 2 years, with no personal details.</li>
        <li>Your profile and ratings: until you delete your account.</li>
        <li>
          After you delete your account: everything is removed at once, except a minimal record (mobile number, email, name, sign-up and
          deletion dates, and how many reports were made against the account), which India&apos;s IT Rules, 2021 ask us to keep for 180
          days. Backup copies are gone within 30 days.
        </li>
      </ul>

      <h2>Who we share it with</h2>
      <p>
        Only the service providers that run Airbuddy for us, each limited to what it needs: Supabase (database, stored in Mumbai, India),
        Vercel (website, run in Mumbai), Google (sign-in and address search), Message Central (sends login codes by SMS, and runs the optional DigiLocker ID check), Cloudflare
        (bot check on login) and our flight data provider. We share data with the police or a court only when the law requires it, for
        example to investigate a crime reported by a rider.
      </p>

      <h2>Security</h2>
      <p>
        Data is encrypted in transit, access is limited to what each part of the service needs, and riders only reach each other through
        the app. If a breach affects your data, we will tell you and the Data Protection Board of India as the law requires.
      </p>

      <h2>Your rights</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>See and correct your profile in the app, or ask us for a summary of the data we hold about you.</li>
        <li>Ask us to correct or erase your data. You can delete your account yourself under Profile, Delete my account.</li>
        <li>Withdraw your consent at any time by deleting your account.</li>
        <li>Nominate someone to use these rights for you if you die or can&apos;t act.</li>
        <li>
          Complain to our <Link href="/contact#grievance" className="underline">Grievance Officer</Link>, and then to the Data
          Protection Board of India.
        </li>
      </ul>
      <p>
        To use any of these rights, email <ContactEmail /> from your registered email, or mention your registered mobile number.
      </p>

      <h2>Age</h2>
      <p>Airbuddy is only for adults aged 18 or over. We remove accounts of anyone younger when we find them.</p>

      <h2>Changes</h2>
      <p>If we change this policy in a way that matters, we&apos;ll tell you in the app before it applies.</p>
    </Prose>
  );
}
