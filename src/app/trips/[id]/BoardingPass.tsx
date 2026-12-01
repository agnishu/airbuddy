"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { parseBoardingPass } from "@/lib/boardingPass";
import { verifyBoardingPass } from "../actions";

export function VerifiedBadge({ small = false }: { small?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-100 font-semibold text-emerald-800 ${small ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"}`}>
      <svg viewBox="0 0 24 24" className={small ? "h-3 w-3" : "h-4 w-4"} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
      {small ? "Pass verified" : "Boarding pass verified"}
    </span>
  );
}

/** Lets the rider scan or upload their boarding pass for this trip. */
export function BoardingPass({ tripId, verified }: { tripId: string; verified: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [saving, startSaving] = useTransition();
  const [done, setDone] = useState(verified);
  const fileRef = useRef<HTMLInputElement>(null);

  function submit(texts: string[]) {
    if (!texts.length) {
      setStatus(null);
      return setError("No barcode found. Make sure the whole barcode is in the picture and sharp, or upload the PDF from the airline.");
    }
    setStatus("Checking…");
    startSaving(async () => {
      const result = await verifyBoardingPass(tripId, texts);
      setStatus(null);
      if ("error" in result) setError(result.error);
      else setDone(true);
    });
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setStatus("Reading the barcode…");
    try {
      const { decodeFile } = await import("@/lib/barcodeScan");
      submit(await decodeFile(file));
    } catch {
      setStatus(null);
      setError("Couldn't read that file. Try a photo or screenshot of the boarding pass.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  if (done) {
    return (
      <section className="card flex items-center justify-between gap-3 text-sm">
        <VerifiedBadge />
        <span className="text-slate-500">Matches can see this</span>
      </section>
    );
  }

  return (
    <section className="card space-y-3 text-sm">
      <div>
        <p className="font-semibold">Verify your boarding pass</p>
        <p className="mt-1 text-slate-600">
          Riders with a verified boarding pass are more likely to be accepted. We check that the name matches your profile and the flight
          matches this trip. Only the result is saved, never the pass.
        </p>
      </div>
      {scanning ? (
        <Scanner
          onResult={(texts) => {
            setScanning(false);
            submit(texts);
          }}
          onCancel={() => setScanning(false)}
          onError={(message) => {
            setScanning(false);
            setError(message);
          }}
        />
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className="btn-primary px-3 py-2 text-sm"
            disabled={saving || !!status}
            onClick={() => {
              setError(null);
              setScanning(true);
            }}
          >
            Scan with camera
          </button>
          <button type="button" className="btn-secondary px-3 py-2 text-sm" disabled={saving || !!status} onClick={() => fileRef.current?.click()}>
            Upload pass
          </button>
          <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
      )}
      <p className="text-xs text-slate-500">Upload a photo, a screenshot or the airline&apos;s PDF. You get the pass after web check-in.</p>
      {status && <p className="text-slate-600">{status}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-red-700">{error}</p>}
    </section>
  );
}

/** Live camera view that reads the barcode as soon as it's in frame. */
function Scanner({ onResult, onCancel, onError }: { onResult: (texts: string[]) => void; onCancel: () => void; onError: (m: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  // Latest callbacks, so the camera isn't restarted each time the parent re-renders.
  const callbacks = useRef({ onResult, onError });
  useEffect(() => {
    callbacks.current = { onResult, onError };
  });

  useEffect(() => {
    const { onResult, onError } = { onResult: (t: string[]) => callbacks.current.onResult(t), onError: (m: string) => callbacks.current.onError(m) };
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();
    const canvas = document.createElement("canvas");

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
      } catch {
        return onError("Couldn't open the camera. Allow camera access, or upload a photo or screenshot instead.");
      }
      const video = videoRef.current;
      if (!video || stopped) return;
      video.srcObject = stream;
      await video.play().catch(() => {});
      const { decodeImage } = await import("@/lib/barcodeScan");

      const tick = async () => {
        if (stopped) return;
        if (video.videoWidth) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
          ctx.drawImage(video, 0, 0);
          const texts = await decodeImage(ctx.getImageData(0, 0, canvas.width, canvas.height), false).catch(() => []);
          // Keep scanning past other barcodes (like a QR code for the airline app) until a boarding pass shows up.
          const passes = texts.filter((t) => parseBoardingPass(t));
          if (passes.length && !stopped) return onResult(passes);
        }
        if (Date.now() - started > 60_000) return onError("Couldn't find a boarding pass barcode. Try uploading a photo or screenshot instead.");
        timer = setTimeout(tick, 250);
      };
      tick();
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-xl bg-black">
        <video ref={videoRef} className="aspect-[4/3] w-full object-cover" playsInline muted />
        <div className="pointer-events-none absolute inset-x-6 top-1/2 h-24 -translate-y-1/2 rounded-lg border-2 border-white/80" />
      </div>
      <p className="text-center text-xs text-slate-500">Hold the barcode inside the box. It reads automatically.</p>
      <button type="button" className="btn-secondary w-full py-2 text-sm" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
