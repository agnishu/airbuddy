"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { previousPath } from "@/lib/navHistory";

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
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

/**
 * Big, easy-to-tap "‹ Back" button for the top of a page (at least 44px tall).
 * When the rider just came from that page, it steps back through the browser
 * history, which shows the page already loaded straight away (then refreshes
 * it quietly), instead of waiting for the server to build it again.
 */
export function BackLink({ href }: { href: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        if (previousPath() === href) {
          e.preventDefault();
          router.back();
        }
      }}
      className="-ml-2 inline-flex min-h-11 shrink-0 touch-manipulation items-center gap-1 rounded-xl px-2 pr-3 text-base font-medium text-sky-700 select-none hover:bg-sky-50 active:scale-95 active:bg-sky-100"
    >
      <BackIcon />
      Back
    </Link>
  );
}
