import Link from "next/link";
import { Header } from "@/components/Header";
import { FEEDBACK_KINDS, FEEDBACK_MAX } from "@/lib/feedback";
import { requireUser } from "@/lib/supabase/server";
import { sendFeedback } from "./actions";
import { PendingButton } from "@/components/PendingButton";

const errors: Record<string, string> = {
  kind: "Choose what it's about.",
  message: "Tell us a little about it.",
  limit: "You've sent a lot of messages today. Please try again tomorrow.",
  save: "Couldn't send that. Please try again.",
};

export default async function FeedbackPage({ searchParams }: PageProps<"/feedback">) {
  const { sent, error, kind, from } = await searchParams;
  await requireUser();
  const back = typeof from === "string" && /^\/[\w\-/]*$/.test(from) ? from : "/profile";

  if (sent) {
    return (
      <>
        <Header title="Thanks!" back="/trips" profileLink={false} />
        <main className="flex-1 space-y-4 px-4 py-6">
          <p className="card">
            Got it. Every message is read, and it helps decide what to fix and build next.
          </p>
          <Link href="/trips" className="btn-primary w-full">
            Back to your trips
          </Link>
        </main>
      </>
    );
  }

  const message = typeof error === "string" ? (errors[error] ?? errors.save) : null;
  const preset = typeof kind === "string" ? kind : "problem";

  return (
    <>
      <Header title="Report a problem or idea" back={back} profileLink={false} />
      <main className="flex-1 px-4 py-6">
        <form action={sendFeedback} className="space-y-5">
          <input type="hidden" name="page" value={back} />
          {message && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{message}</p>}
          <fieldset>
            <legend className="label">What is it about?</legend>
            <div className="space-y-2">
              {FEEDBACK_KINDS.map((k) => (
                <label key={k.value} className="card flex items-center gap-3 py-3">
                  <input
                    type="radio"
                    name="kind"
                    value={k.value}
                    defaultChecked={k.value === preset}
                    required
                    className="h-5 w-5 accent-sky-700"
                  />
                  {k.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label className="label" htmlFor="message">
              Tell us more
            </label>
            <textarea
              id="message"
              name="message"
              className="field min-h-36"
              required
              maxLength={FEEDBACK_MAX}
              placeholder="What happened, or what would make Airbuddy better for you?"
            />
            <p className="mt-1 text-sm text-slate-500">
              For a safety issue with another rider, use the Safety button in your chat instead.
            </p>
          </div>
          <PendingButton pendingLabel="Sending…">Send</PendingButton>
        </form>
      </main>
    </>
  );
}
