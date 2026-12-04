"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { PhotoUpload } from "./PhotoUpload";

type Draft = { full_name: string; gender: string; terms: boolean };

const PHOTO_MISSING = "Please add a photo so your match can recognise you.";

/** Where the half-filled form is kept, per rider, for as long as the tab is open. */
export function draftKey(userId: string) {
  return `airbuddy:profile-draft:${userId}`;
}

function readDraft(userId: string): Partial<Draft> | null {
  try {
    const raw = sessionStorage.getItem(draftKey(userId));
    return raw ? (JSON.parse(raw) as Partial<Draft>) : null;
  } catch {
    return null;
  }
}

function writeDraft(userId: string, draft: Draft) {
  try {
    sessionStorage.setItem(draftKey(userId), JSON.stringify(draft));
  } catch {
    // Private mode or storage full: the form still works, it just can't survive a reload.
  }
}

/**
 * The sign-up profile form with its photo. What the rider types is kept in state and in sessionStorage, so it
 * survives taking the selfie (Android often reloads the page after the camera app), a "photo missing" round trip,
 * and filling things in in any order.
 */
export function ProfileSetup({
  userId,
  initialPhotoUrl,
  initialName,
  lockedGender,
  needsTerms,
  next,
  genders,
  action,
  children,
}: {
  userId: string;
  initialPhotoUrl: string | null;
  initialName: string;
  lockedGender: string | null;
  needsTerms: boolean;
  next: string;
  genders: { value: string; label: string }[];
  action: (formData: FormData) => void | Promise<void>;
  children?: ReactNode;
}) {
  const [photoUrl, setPhotoUrl] = useState(initialPhotoUrl);
  const [draft, setDraft] = useState<Draft>({ full_name: initialName, gender: "", terms: false });
  const [restored, setRestored] = useState(false);
  const [photoMissing, setPhotoMissing] = useState(false);

  // Bring back what was typed before a reload. Done after mount so the server and browser render the same HTML.
  useEffect(() => {
    const saved = readDraft(userId);
    if (saved) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage only exists in the browser
      setDraft((d) => ({
        full_name: typeof saved.full_name === "string" && saved.full_name ? saved.full_name : d.full_name,
        gender: typeof saved.gender === "string" ? saved.gender : d.gender,
        terms: saved.terms === true,
      }));
    }
    setRestored(true);
  }, [userId]);

  useEffect(() => {
    if (restored) writeDraft(userId, draft);
  }, [restored, userId, draft]);

  const update = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const lockedLabel = lockedGender ? (genders.find((g) => g.value === lockedGender)?.label ?? lockedGender) : null;

  return (
    <>
      <PhotoUpload
        userId={userId}
        initialUrl={initialPhotoUrl}
        onUploaded={(url) => {
          setPhotoUrl(url);
          setPhotoMissing(false);
        }}
      />

      {children}

      {photoMissing && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{PHOTO_MISSING}</p>}

      <form
        action={action}
        className="space-y-5"
        onSubmit={(e) => {
          // No photo yet: say so here instead of a trip to the server.
          if (!photoUrl) {
            e.preventDefault();
            setPhotoMissing(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }
        }}
      >
        <input type="hidden" name="next" value={next} />
        <div>
          <label className="label" htmlFor="full_name">
            Name
          </label>
          <input
            id="full_name"
            name="full_name"
            className="field"
            value={draft.full_name}
            onChange={(e) => update({ full_name: e.target.value })}
            required
            maxLength={80}
            autoComplete="name"
          />
          <p className="mt-1 text-sm text-slate-500">
            As on your boarding pass. Riders see only your first name. You can&apos;t change it later.
          </p>
        </div>
        {lockedLabel ? (
          <div>
            <p className="label">Gender</p>
            <p className="card py-3">{lockedLabel}</p>
            <p className="mt-1 text-sm text-slate-500">
              Used only for same-gender matching and never shown to other riders. It can&apos;t be changed once set;
              contact us if it&apos;s wrong.
            </p>
          </div>
        ) : (
          <fieldset>
            <legend className="label">Gender</legend>
            <p className="mb-2 text-sm text-slate-500">
              Only used for same-gender matching and never shown. You can&apos;t change it later.
            </p>
            <div className="space-y-2">
              {genders.map((g) => (
                <label key={g.value} className="card flex items-center gap-3 py-3">
                  <input
                    type="radio"
                    name="gender"
                    value={g.value}
                    checked={draft.gender === g.value}
                    onChange={() => update({ gender: g.value })}
                    required
                    className="h-5 w-5 accent-sky-700"
                  />
                  {g.label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {needsTerms && (
          <label className="flex items-start gap-3 text-sm text-slate-700">
            <input
              type="checkbox"
              name="terms"
              checked={draft.terms}
              onChange={(e) => update({ terms: e.target.checked })}
              required
              className="mt-0.5 h-5 w-5 shrink-0 accent-sky-700"
            />
            <span>
              I&apos;m 18 or older and I agree to the{" "}
              <Link href="/terms" className="font-medium text-sky-700 underline" target="_blank">
                Terms
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="font-medium text-sky-700 underline" target="_blank">
                Privacy Policy
              </Link>
              . I understand riders are strangers, and I decide for myself who I share a ride with.
            </span>
          </label>
        )}
        <button className="btn-primary w-full">Continue</button>
      </form>
    </>
  );
}
