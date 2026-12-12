"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { inAppBrowser } from "@/lib/adSource";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Platform = "ios" | "android" | null;

declare global {
  interface Window {
    __installEvent?: InstallEvent | null;
  }
}

const KEY = "airbuddy-install-dismissed-at";
/** Set once Android tells us Airbuddy was installed, so the browser tab stops asking. */
const INSTALLED_KEY = "airbuddy-installed-at";
/** After "Later", ask again after this long. */
const ASK_AGAIN_MS = 3 * 24 * 3_600_000;

function platform(): Platform {
  const ua = navigator.userAgent;
  // Instagram's or Facebook's own browser can't add to the Home Screen; the login page suggests Chrome or Safari instead.
  if (inAppBrowser(ua)) return null;
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return null;
}

function isInstalled() {
  if (window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true) return true;
  try {
    return !!localStorage.getItem(INSTALLED_KEY);
  } catch {
    return false;
  }
}

function rememberInstalled() {
  try {
    localStorage.setItem(INSTALLED_KEY, String(Date.now()));
  } catch {}
  window.dispatchEvent(new Event("airbuddy-installed"));
}

// Android fires this whichever way the app was added (our button or Chrome's own menu).
if (typeof window !== "undefined") window.addEventListener("appinstalled", rememberInstalled);

function recentlyDismissed() {
  try {
    return Date.now() - Number(localStorage.getItem(KEY) ?? 0) < ASK_AGAIN_MS;
  } catch {
    return false;
  }
}

/** Which device to show steps for, or null when the prompt shouldn't show. Read only in the browser. */
function readTarget(): Platform {
  const p = platform();
  return p && !isInstalled() && !recentlyDismissed() ? p : null;
}

const noSubscribe = () => () => {};
function subscribeInstall(onChange: () => void) {
  window.addEventListener("installready", onChange);
  return () => window.removeEventListener("installready", onChange);
}

function rememberLater() {
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {}
}

function subscribeInstalled(onChange: () => void) {
  window.addEventListener("airbuddy-installed", onChange);
  return () => window.removeEventListener("airbuddy-installed", onChange);
}

/** The phone to show steps for while Airbuddy isn't installed yet, ignoring "Later". */
function bannerTarget(): Platform {
  const p = platform();
  return p && !isInstalled() ? p : null;
}

/**
 * A slim strip at the top of every screen for phone users still in a browser tab, until Airbuddy is on their
 * Home Screen. "Later" on the big sheet only hides the sheet; this strip stays as a quiet reminder.
 * Not on the landing page, where "Find a ride buddy" already offers it.
 */
export function InstallBanner() {
  const target = useSyncExternalStore(subscribeInstalled, bannerTarget, () => null);
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  if (!target || pathname === "/") return null;
  return (
    <>
      <div className="flex items-center gap-3 border-b border-sky-100 bg-sky-50 px-4 py-2.5 text-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon-192.png" alt="" className="h-8 w-8 rounded-lg" />
        <p className="flex-1 leading-tight">
          <span className="block font-semibold text-slate-900">Use Airbuddy like an app</span>
          <span className="text-xs text-slate-600">Add it to your Home Screen for an app-like experience.</span>
        </p>
        <button type="button" className="btn-primary px-4 py-1.5 text-sm" aria-label="Add Airbuddy to your Home Screen" onClick={() => setOpen(true)}>
          Add
        </button>
      </div>
      {open && (
        <InstallSheet
          target={target}
          beforeSignIn={pathname.startsWith("/login")}
          onDone={() => setOpen(false)}
          onLater={() => {
            rememberLater();
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function useInstallEvent() {
  return useSyncExternalStore(subscribeInstall, () => window.__installEvent ?? null, () => null);
}

/**
 * Asks phone users to add Airbuddy to their Home Screen. On iPhone this is the only way to get ride alerts.
 * Hidden when already opened from the Home Screen, and for 3 days after "Later".
 */
export function InstallPrompt() {
  const target = useSyncExternalStore(noSubscribe, readTarget, () => null);
  const [closed, setClosed] = useState(false);
  if (!target || closed) return null;
  return (
    <InstallSheet
      target={target}
      beforeSignIn={false}
      onDone={() => setClosed(true)}
      onLater={() => {
        rememberLater();
        setClosed(true);
      }}
    />
  );
}

/**
 * "Get started" on the landing page. On phones it first offers adding Airbuddy to the Home Screen,
 * so riders sign in once, inside the app (an iPhone Home Screen app doesn't share Safari's sign-in).
 */
export function GetStartedButton({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const router = useRouter();
  const [target, setTarget] = useState<Platform>(null);
  const go = () => router.push(href);
  return (
    <>
      <a
        href={href}
        className={className}
        onClick={(e) => {
          const t = readTarget();
          if (!t) return;
          e.preventDefault();
          setTarget(t);
        }}
      >
        {children}
      </a>
      {target && (
        <InstallSheet
          target={target}
          beforeSignIn
          onDone={() => setTarget(null)}
          onLater={() => {
            rememberLater();
            setTarget(null);
            go();
          }}
        />
      )}
    </>
  );
}

function InstallSheet({
  target,
  beforeSignIn,
  onDone,
  onLater,
}: {
  target: "ios" | "android";
  beforeSignIn: boolean;
  onDone: () => void;
  onLater: () => void;
}) {
  const installEvent = useInstallEvent();
  const oneTap = target === "android" && installEvent;

  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    const { outcome } = await installEvent.userChoice;
    window.__installEvent = null;
    if (outcome === "accepted") {
      rememberInstalled();
      onDone();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="install-title">
      <div className="w-full max-w-md space-y-4 rounded-t-3xl bg-white p-6 shadow-xl sm:rounded-3xl">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon-192.png" alt="" className="h-12 w-12 rounded-xl" />
          <h2 id="install-title" className="text-lg font-semibold">
            {beforeSignIn ? "First, add Airbuddy to your Home Screen" : "Add Airbuddy to your Home Screen"}
          </h2>
        </div>
        <p className="text-sm text-slate-700">
          This is important: it&apos;s how you get an alert the moment someone wants to share your ride or messages you.
          {target === "ios" ? " On iPhone, alerts only work once Airbuddy is on your Home Screen." : ""} It also opens faster,
          like an app.
          {beforeSignIn && target === "ios" ? " Do it now and you'll only need to sign in once, inside the app." : ""}
        </p>

        {target === "ios" ? (
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>
              Tap the <span className="font-semibold">Share</span> button <ShareIcon /> in your browser (Safari or Chrome), at the bottom or top of the screen.
            </li>
            <li>
              Scroll down and tap <span className="font-semibold">Add to Home Screen</span>, then{" "}
              <span className="font-semibold">Add</span>.
            </li>
            <li>
              {beforeSignIn
                ? "Open Airbuddy from your Home Screen and sign in there."
                : "Open Airbuddy from your Home Screen, sign in once more, and turn on notifications."}
            </li>
          </ol>
        ) : oneTap ? null : (
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>
              Tap the <span className="font-semibold">⋮</span> menu at the top right of Chrome.
            </li>
            <li>
              Tap <span className="font-semibold">Add to Home screen</span> or <span className="font-semibold">Install app</span>.
            </li>
            <li>{beforeSignIn ? "Open Airbuddy from your Home Screen and sign in there." : "Open Airbuddy from your Home Screen and turn on notifications."}</li>
          </ol>
        )}

        <div className="space-y-2">
          {oneTap && (
            <button className="btn-primary w-full" onClick={() => install().catch(() => {})}>
              Add to Home Screen
            </button>
          )}
          <button className={oneTap ? "w-full py-2 text-sm text-slate-500" : "btn-secondary w-full"} onClick={onLater}>
            {beforeSignIn ? "Continue in the browser for now" : oneTap ? "Later" : "Got it, I'll do it later"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" className="inline h-4 w-4 align-[-2px] text-sky-700" fill="none" stroke="currentColor" strokeWidth="2" aria-label="Share">
      <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
