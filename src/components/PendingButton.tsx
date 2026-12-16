"use client";

import { useFormStatus } from "react-dom";

/**
 * A form's submit button that greys out and shows a spinner the moment it's tapped, so riders
 * see their tap landed while the server saves the change and the page updates.
 */
export function PendingButton({
  children,
  pendingLabel = "One moment…",
  className = "btn-primary w-full",
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button className={`${className} disabled:cursor-wait`} disabled={pending} aria-busy={pending}>
      {pending ? (
        <>
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}
