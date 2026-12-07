import Link from "next/link";
import { ContactEmail } from "@/components/ContactEmail";
import { Prose } from "@/components/Prose";
import { LEGAL_UPDATED } from "@/lib/legal";

export const metadata = { title: "Terms · Airbuddy" };

export default function TermsPage() {
  return (
    <Prose title="Terms">
      <p className="text-xs text-slate-500">Last updated {LEGAL_UPDATED}</p>
      <p>
        These terms apply when you use Airbuddy (airbuddy.co.in). By creating an account you agree to them and to our{" "}
        <Link href="/privacy" className="underline">Privacy Policy</Link>.
      </p>

      <h2>What Airbuddy is</h2>
      <p>
        Airbuddy introduces travellers going to or from the same airport at a similar time, so they can share a cab. We are not a
        transport provider, cab company or carpooling service. You book and pay for a licensed taxi or ride-hailing cab yourselves, and
        you decide whether to share a ride. We don&apos;t take any fare, and we aren&apos;t a party to the ride or to any arrangement
        between riders.
      </p>

      <h2>Your safety is your decision</h2>
      <p>
        Airbuddy introduces you to other travellers, who are strangers to you. We check mobile numbers and, when riders add them,
        boarding passes and IDs (through DigiLocker, if a rider chooses to), but we can&apos;t promise how anyone will behave. Gender is
        checked only for riders with the ID verified badge; for everyone else it is chosen by the rider and not checked. You alone decide whether to share a ride, and you can back out at any time, even at pickup, without giving a
        reason.
      </p>
      <p>
        When you meet, check that the person looks like their profile photo. Share your live location with family or a friend for the
        whole ride. Never pay anyone before you meet. In an emergency, call 112. Report anyone who makes you uncomfortable from Safety in
        the chat.
      </p>

      <h2>Who can use it</h2>
      <p>
        You must be 18 or older, use your real name, and have only one account. A photo is optional, but if you add one it must be a
        clear, recent photo of your own face. If you don&apos;t look like your photo when you meet, riders can cancel the ride without
        giving a reason, and we can block your account. We remove accounts of anyone under 18.
      </p>

      <h2>What you must not do</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Harass, threaten, stalk or discriminate against anyone, in the app or during a ride.</li>
        <li>Pretend to be someone else, or give a false name, photo, gender or trip.</li>
        <li>Ask riders for money, payment in advance, or personal details they haven&apos;t offered.</li>
        <li>Use Airbuddy to run a taxi or any business, advertise, or send spam.</li>
        <li>Share anything sexual, hateful, illegal or that infringes someone else&apos;s rights.</li>
        <li>Copy, scrape or misuse other riders&apos; information, or try to break or overload the service.</li>
      </ul>

      <h2>Reports, pauses and removal</h2>
      <p>
        We review every report. We may warn, pause or remove an account that breaks these terms or puts others at risk, and we may share
        information with the police when the law requires it. An account reported by two different riders is paused while we review it.
        If you think we got it wrong, contact our <Link href="/contact#grievance" className="underline">Grievance Officer</Link>.
      </p>

      <h2>Donations</h2>
      <p>Airbuddy is free. Donations are optional, go towards running the service, buy nothing, and are not refundable.</p>

      <h2>Our responsibility</h2>
      <p>
        We provide Airbuddy as it is and try to keep it working, but we can&apos;t promise it will always be available, that you&apos;ll
        find a match, or that flight details are correct. To the extent the law allows, we are not responsible for the conduct of riders,
        the ride itself, missed flights, or any loss that comes from them.
      </p>

      <h2>Changes and ending</h2>
      <p>
        You can delete your account at any time under Profile. We may change these terms, and will tell you in the app before important
        changes apply. We may stop or change the service.
      </p>

      <h2>Law and complaints</h2>
      <p>
        These terms are governed by the laws of India, and the courts in Bengaluru, Karnataka have jurisdiction. For questions or
        complaints, email <ContactEmail /> or see our <Link href="/contact" className="underline">Contact page</Link>.
      </p>
    </Prose>
  );
}
