"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { markPopped, recordPath, takePopped } from "@/lib/navHistory";

/**
 * Tracks the in-app page history for the Back button. After any back or
 * forward step (our Back button or the phone's own), the page shown straight
 * from memory is quietly refreshed so its details are up to date.
 */
export function NavHistory() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    window.addEventListener("popstate", markPopped);
    return () => window.removeEventListener("popstate", markPopped);
  }, []);

  useEffect(() => {
    recordPath(pathname);
    if (takePopped()) router.refresh();
  }, [pathname, router]);

  return null;
}
