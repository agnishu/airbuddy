"use client";

import Link, { useLinkStatus } from "next/link";

/** Chevron that turns into a spinner the moment the link is tapped. */
function BackIcon() {
  const { pending } = useLinkStatus();
  if (pending) {
    return (
      <span
        aria-hidden="true"
        className="h-5 w-5 animate-spin rounded-full border-2 border-sky-700 border-t-transparent"
      />
    );
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
    >
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

/** Big, easy-to-tap "‹ Back" button for the top of a page (at least 44px tall). */
export function BackLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      prefetch
      className="-ml-2 inline-flex min-h-11 shrink-0 touch-manipulation items-center gap-1 rounded-xl px-2 pr-3 text-base font-medium text-sky-700 select-none hover:bg-sky-50 active:scale-95 active:bg-sky-100"
    >
      <BackIcon />
      Back
    </Link>
  );
}
