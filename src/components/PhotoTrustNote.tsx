/**
 * Why a photo matters, and what happens if it isn't really you. Shown wherever a rider adds a photo.
 */
export function PhotoTrustNote({ hasPhoto }: { hasPhoto: boolean }) {
  return (
    <div className="space-y-1.5 rounded-xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200">
      {!hasPhoto && (
        <p>
          <strong>Without a photo, riders are less likely to trust you</strong> or accept your request.
        </p>
      )}
      <p>
        <strong>Use a clear, recent photo of your own face.</strong> If you don&apos;t look like your photo when you meet, riders can cancel
        the ride without giving a reason, and your account can be blocked.
      </p>
    </div>
  );
}
