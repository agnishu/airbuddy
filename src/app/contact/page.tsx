import Link from "next/link";
import { Prose } from "@/components/Prose";
import { contactDetails } from "@/lib/legal";

export const metadata = { title: "Contact · Airbuddy" };

export default function ContactPage() {
  const { email, officer } = contactDetails();
  const mail = email ? (
    <a href={`mailto:${email}`} className="font-medium text-sky-700 underline">
      {email}
    </a>
  ) : (
    <span>the address shown here once it is set up</span>
  );
  return (
    <Prose title="Contact">
      <p>
        In an emergency, call <strong>112</strong> first. Then tell us, so we can act on the other rider&apos;s account.
      </p>
      <h2>Help and questions</h2>
      <p>Email {mail}. We read every message and usually reply within a day.</p>
      <p>
        Inside the app you can also use <Link href="/feedback" className="underline">Report a problem or idea</Link>, or Safety, then
        Report, in any chat.
      </p>
      <h2 id="grievance">Grievance Officer</h2>
      <p>
        Under India&apos;s Information Technology Rules, 2021 and the Digital Personal Data Protection Act, 2023, you can complain to our
        Grievance Officer about anything on Airbuddy: another rider&apos;s behaviour, a profile or message, how we handle your data, or a
        decision we made about your account.
      </p>
      <ul className="list-disc space-y-1 pl-5">
        <li>Name: {officer ?? "to be announced"}</li>
        <li>Email: {mail}</li>
      </ul>
      <p>
        Tell us your registered mobile number or email, what happened, and when. We acknowledge every complaint within 24 hours and
        resolve it within 15 days. Complaints about impersonation or intimate images of you are acted on within 24 hours.
      </p>
      <p>
        If you&apos;re not satisfied with our answer about your personal data, you can complain to the Data Protection Board of India.
      </p>
    </Prose>
  );
}
