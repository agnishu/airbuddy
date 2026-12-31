import Link from "next/link";
import { redirect } from "next/navigation";
import { airportCity } from "@/lib/airportCity";
import type { Direction } from "@/lib/rideTime";
import { HomeTripStart, type AirportCount } from "./HomeTripStart";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient, currentUser } from "@/lib/supabase/server";

export default async function Home({ searchParams }: PageProps<"/">) {
  const { deleted } = await searchParams;
  if (!isSupabaseConfigured) return <SetupNeeded />;

  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (user) redirect("/trips");

  // How many riders are looking right now, per airport (counts only). Empty until the 2026-12-31 SQL is run.
  const { data: countRows } = await supabase.rpc("rider_counts_by_airport");
  const counts: AirportCount[] = ((countRows ?? []) as { airport_iata: string; direction: Direction; riders: number }[]).map((r) => ({
    iata: r.airport_iata,
    city: airportCity(r.airport_iata) ?? r.airport_iata,
    direction: r.direction,
    riders: r.riders,
  }));
  const busiest = counts.slice(0, 4);

  return (
    <main className="flex flex-1 flex-col px-6 py-8">
      {deleted && (
        <p className="mb-6 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Your account and all its data have been deleted.</p>
      )}
      <div className="flex items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" className="h-9 w-9" />
        <span className="text-lg font-bold tracking-tight text-sky-800">Airbuddy</span>
      </div>

      <h1 className="mt-8 text-[2.1rem] font-bold leading-tight">Split your airport cab with someone going your way.</h1>
      <p className="mt-3 text-lg text-slate-600">Halve the fare. A ₹1,000 airport cab becomes about ₹500 each.</p>

      <div className="mt-6">
        <HomeTripStart counts={counts} />
        <p className="mt-3 text-center text-sm text-slate-600">
          Already a member?{" "}
          <Link href="/login" className="font-medium text-sky-700 underline">
            Log in
          </Link>
        </p>
      </div>

      {busiest.length > 0 && (
        <section className="mt-8" aria-label="Looking for a ride buddy right now">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Looking for a ride buddy right now</h2>
          <ul className="mt-3 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white text-sm">
            {busiest.map((c) => (
              <li key={`${c.iata}-${c.direction}`} className="flex items-center justify-between gap-3 px-4 py-3">
                <span>
                  <span className="font-semibold">{c.direction === "to_airport" ? "To" : "From"} {c.city}</span>{" "}
                  <span className="text-slate-500">({c.iata})</span>
                </span>
                <span className="shrink-0 text-slate-700">
                  {c.riders} {c.riders === 1 ? "rider" : "riders"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <h2 className="mt-10 text-sm font-semibold tracking-wide text-slate-500 uppercase">How it works</h2>
      <ol className="mt-3 space-y-4">
        <Step n={1} title="Add your flight">Enter your flight number and where you&apos;re leaving from. We fill in the times.</Step>
        <Step n={2} title="See riders near you">
          We show travellers nearby (closest first, up to 5 km) leaving within an hour of you, with their first name and photo.
        </Step>
        <Step n={3} title="Chat, agree, ride">Agree a pickup point in the app, one of you books the Uber, and you split the fare.</Step>
      </ol>

      <div aria-hidden className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="text-xs font-semibold text-slate-500">Example match</p>
        <div className="mt-3 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-pink-100 font-semibold text-pink-700">P</div>
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">
              Priya{" "}
              <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Pass verified</span>
            </p>
            <p className="text-slate-600">HAL 2nd Stage · under 1 km</p>
            <p className="text-slate-600">leaves 15 min after you</p>
          </div>
          <span className="rounded-xl bg-sky-700 px-3 py-2 text-xs font-semibold text-white">Ask to share</span>
        </div>
      </div>

      <ul className="mt-8 space-y-2 text-sm text-slate-700">
        <li className="flex gap-2"><Tick />Your address and number are never shown, only your area and distance</li>
        <li className="flex gap-2"><Tick />Same-gender matching, on by default for women</li>
        <li className="flex gap-2"><Tick />Works for trips to and from every airport in India</li>
      </ul>

      <p className="mt-10 text-center text-xs text-slate-500">
        <Link href="/privacy" className="underline">
          Privacy
        </Link>{" "}
        ·{" "}
        <Link href="/terms" className="underline">
          Terms
        </Link>{" "}
        ·{" "}
        <Link href="/contact" className="underline">
          Contact
        </Link>
      </p>
    </main>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-800">{n}</span>
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="text-sm text-slate-600">{children}</span>
      </span>
    </li>
  );
}

function Tick() {
  return (
    <svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m5 12 5 5 9-10" />
    </svg>
  );
}

function SetupNeeded() {
  return (
    <main className="flex flex-1 flex-col justify-center px-6 py-10">
      <p className="text-sm font-semibold tracking-wide text-sky-700 uppercase">Airbuddy</p>
      <h1 className="mt-3 text-3xl font-bold">Almost ready</h1>
      <p className="mt-4 text-slate-600">
        The app is deployed but not connected to its database yet. In Vercel, add{" "}
        <code className="rounded bg-slate-100 px-1">NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
        <code className="rounded bg-slate-100 px-1">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> and{" "}
        <code className="rounded bg-slate-100 px-1">SUPABASE_SECRET_KEY</code> under Settings → Environment
        Variables, then redeploy.
      </p>
    </main>
  );
}
