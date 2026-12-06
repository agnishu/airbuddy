import { contactDetails } from "@/lib/legal";

/** The support email as a link, or a pointer to the Contact page when it isn't set. */
export function ContactEmail() {
  const { email } = contactDetails();
  if (!email)
    return (
      <a href="/contact" className="font-medium text-sky-700 underline">
        our Contact page
      </a>
    );
  return (
    <a href={`mailto:${email}`} className="font-medium text-sky-700 underline">
      {email}
    </a>
  );
}
