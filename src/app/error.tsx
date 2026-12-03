"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { reportCrash } from "./feedback/actions";

// Shown instead of a blank page when something crashes. The crash is saved for the admin dashboard.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const path = usePathname();
  useEffect(() => {
    const message = error instanceof Error ? error.message : String(error);
    const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : undefined;
    reportCrash({ message, digest, path }).catch(() => {});
  }, [error, path]);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-20 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-slate-600">Sorry about that. Trying again usually fixes it.</p>
      <button className="btn-primary w-full" onClick={() => retry()}>
        Try again
      </button>
      <Link href={`/feedback?kind=problem&from=${encodeURIComponent(path)}`} className="text-sm font-medium text-sky-700 underline">
        Tell us what happened
      </Link>
    </main>
  );
}
