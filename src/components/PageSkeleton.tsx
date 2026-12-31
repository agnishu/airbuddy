import { Header } from "@/components/Header";
import { PlaneLoader } from "@/components/PlaneLoader";

const LABELS = { cards: "Getting your trips…", trip: "Getting your trip…", chat: "Opening the chat…", form: "Getting things ready…" };

/**
 * Shown the moment a link is tapped, with the real header and the flying plane,
 * so moving around the app feels instant while the server gets the data.
 */
export function PageSkeleton({ title, back, kind = "cards", label }: { title: string; back?: string; kind?: keyof typeof LABELS; label?: string }) {
  return (
    <>
      <Header title={title} back={back} />
      <main className="flex flex-1 flex-col items-center justify-center px-4 pb-24">
        <PlaneLoader label={label ?? LABELS[kind]} />
      </main>
    </>
  );
}
