import { Prose } from "@/components/Prose";

export const metadata = { title: "Privacy · Airbuddy" };

export default function PrivacyPage() {
  return (
    <Prose title="Privacy">
      <p>
        This is a starting draft for Airbuddy&apos;s privacy policy. Have it reviewed against India&apos;s Digital Personal Data
        Protection Act before public launch.
      </p>
      <h2>What we collect</h2>
      <p>
        Your mobile number (if you log in with it) or your name, photo and email (if you use Google sign-in); the profile
        photo you upload; your gender, if you choose to give it; and for each trip, your flight,
        address, and the time you want to travel.
      </p>
      <p>
        If you verify a boarding pass, your phone reads its barcode and sends us only the barcode text (name, flight, date and
        airports). We check it against your profile and trip, keep only whether it matched, and discard the rest. The photo or PDF
        never leaves your phone.
      </p>
      <h2>What other riders see</h2>
      <p>
        Only your first name, photo, the area you&apos;re in, a rough distance (under 1 km, 1 to 2 km or 2 to 5 km) and how far apart your
        times are, and whether your boarding pass is verified. Never your address, email, phone number or gender.
      </p>
      <h2>How long we keep it</h2>
      <p>
        Trips and chats are deleted 7 days after you travel, except messages attached to a safety report. You can delete your
        account at any time under Profile, Delete my account. That removes your data straight away, and any copies in our backups
        are gone within 30 days.
      </p>
      <h2>Who we share it with</h2>
      <p>
        Our service providers only: Supabase (database, in India), Vercel (hosting), Google (sign-in and address search), Message Central
        (sends login codes by SMS), Cloudflare (bot check on login) and our flight data provider. We don&apos;t sell your data.
      </p>
    </Prose>
  );
}
