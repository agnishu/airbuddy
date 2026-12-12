"use client";

import { useState } from "react";
import { chromeIntentUrl } from "@/lib/adSource";

/**
 * Shown on the login page inside Instagram's or Facebook's own browser, where Google sign-in
 * is blocked by Google. Phone login works there, so this only offers a way out for Google users.
 */
export function InAppBrowserNote({ app, android }: { app: string; android: boolean }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-xl bg-sky-50 p-4 text-sm text-sky-900" data-testid="in-app-browser-note">
      <p className="font-medium">You&apos;re in {app}&apos;s browser</p>
      <p className="mt-1">
        Phone login works here. To log in with Google or add Airbuddy to your Home Screen, open this page in {android ? "Chrome" : "Safari"}: tap{" "}
        <span aria-label="the menu button">⋯</span> {android ? "at the top right" : "at the top or bottom right"}, then <b>Open in {android ? "browser" : "external browser"}</b>.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {android && (
          <button type="button" className="btn-secondary px-3 py-2 text-sm" onClick={() => window.location.assign(chromeIntentUrl(window.location.href))}>
            Open in Chrome
          </button>
        )}
        <button type="button" onClick={copy} className="btn-secondary px-3 py-2 text-sm">
          {copied ? "Link copied" : "Copy link"}
        </button>
      </div>
    </div>
  );
}
