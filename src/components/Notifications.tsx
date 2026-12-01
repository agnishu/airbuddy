"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { removePushSubscription, savePushSubscription } from "@/app/notifications/actions";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

type State = "loading" | "unsupported" | "ios-install" | "off" | "on" | "blocked";

function keyBytes(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isInstalled() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

async function registration() {
  return navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
}

/** The rider's notification state on this device, plus turn on / off. */
function useNotifications() {
  const [state, setState] = useState<State>("loading");

  useEffect(() => {
    (async () => {
      if (!PUBLIC_KEY) return setState("unsupported");
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      // iPhones only allow notifications for web apps added to the Home Screen.
      if (!supported) return setState(isIos() && !isInstalled() ? "ios-install" : "unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      const reg = await registration();
      const sub = await reg.pushManager.getSubscription();
      if (sub && Notification.permission === "granted") {
        // Re-link the device in case someone else logged in on it before.
        await savePushSubscription(sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } });
        setState("on");
      } else setState("off");
    })().catch(() => setState("unsupported"));
  }, []);

  const turnOn = useCallback(async () => {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return setState(permission === "denied" ? "blocked" : "off");
    const reg = await registration();
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY!) }));
    const { ok } = await savePushSubscription(sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } });
    setState(ok ? "on" : "off");
  }, []);

  const turnOff = useCallback(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await removePushSubscription(sub.endpoint);
      await sub.unsubscribe();
    }
    setState("off");
  }, []);

  return { state, turnOn, turnOff };
}

const noSubscribe = () => () => {};
const DISMISS_KEY = "airbuddy-notify-card-dismissed-at";
/** After "Not now", the card stays away this long. */
const DISMISS_MS = 7 * 24 * 3_600_000;

function recentlyDismissed() {
  try {
    return Date.now() - Number(localStorage.getItem(DISMISS_KEY) ?? 0) < DISMISS_MS;
  } catch {
    return false;
  }
}

function isAndroid() {
  return /Android/i.test(navigator.userAgent);
}

/**
 * One card on Your trips asking riders to turn notifications on. Hidden once they are on, and for a
 * week after "Not now".
 */
export function NotificationsPrompt() {
  const { state, turnOn } = useNotifications();
  const [busy, setBusy] = useState(false);
  const dismissedBefore = useSyncExternalStore(noSubscribe, recentlyDismissed, () => true);
  const [closed, setClosed] = useState(false);
  if (dismissedBefore || closed) return null;

  function notNow() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
    setClosed(true);
  }

  const dismiss = (
    <button type="button" className="px-1 py-2 text-sm font-medium text-slate-500" onClick={notNow}>
      Not now
    </button>
  );

  if (state === "ios-install") {
    return (
      <div className="card space-y-2 text-sm">
        <p className="font-semibold">Get told when someone wants to share your ride</p>
        <p className="text-slate-600">
          On iPhone, add Airbuddy to your Home Screen first: tap the Share button in your browser (Safari or Chrome), then
          &ldquo;Add to Home Screen&rdquo;. Open Airbuddy from there and turn on notifications.
        </p>
        {dismiss}
      </div>
    );
  }
  if (state === "blocked") {
    return (
      <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
        <p className="font-semibold">Notifications are blocked, so you won&apos;t hear about ride requests</p>
        <p>
          {isAndroid()
            ? "To allow them in Chrome: tap the icon to the left of the web address, then Permissions, then Notifications, and choose Allow. Then reload this page."
            : isIos()
              ? "To allow them: open the iPhone Settings app, tap Notifications, find Airbuddy and turn on Allow Notifications."
              : "Allow notifications for this site in your browser's site settings, then reload this page."}
        </p>
        {dismiss}
      </div>
    );
  }
  if (state !== "off") return null;
  return (
    <div className="card space-y-3 text-sm">
      <p>
        <span className="block font-semibold">Turn on notifications</span>
        <span className="text-slate-600">Hear straight away when someone wants to share your ride or messages you.</span>
      </p>
      <div className="flex items-center gap-3">
        <button
          className="btn-primary px-5 py-2 text-sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await turnOn().catch(() => {});
            setBusy(false);
          }}
        >
          Turn on
        </button>
        {dismiss}
      </div>
    </div>
  );
}

/** On/off switch for the profile page. */
export function NotificationsSetting() {
  const { state, turnOn, turnOff } = useNotifications();
  if (state === "loading" || state === "unsupported") return null;
  return (
    <div className="card flex items-center justify-between gap-3 text-sm">
      <span>
        <span className="block font-medium">Notifications on this phone</span>
        <span className="text-slate-500">
          {state === "on"
            ? "On: ride requests, replies and chat messages."
            : state === "blocked"
              ? "Blocked in your browser's site settings."
              : state === "ios-install"
                ? "Add Airbuddy to your Home Screen to turn these on."
                : "Off"}
        </span>
      </span>
      {(state === "on" || state === "off") && (
        <button
          className={state === "on" ? "btn-secondary px-4 py-2 text-sm" : "btn-primary px-4 py-2 text-sm"}
          onClick={() => (state === "on" ? turnOff() : turnOn()).catch(() => {})}
        >
          {state === "on" ? "Turn off" : "Turn on"}
        </button>
      )}
    </div>
  );
}

/** Signs out, first unlinking this phone so the next person to log in doesn't get your alerts. */
export function SignOutButton({ signOut }: { signOut: () => Promise<void> }) {
  return (
    <button
      className="btn-secondary w-full"
      onClick={async () => {
        try {
          const reg = await navigator.serviceWorker?.getRegistration();
          const sub = await reg?.pushManager.getSubscription();
          if (sub) {
            await removePushSubscription(sub.endpoint);
            await sub.unsubscribe();
          }
        } catch {}
        await signOut();
      }}
    >
      Sign out
    </button>
  );
}
