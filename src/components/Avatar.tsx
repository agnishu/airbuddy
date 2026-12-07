/* eslint-disable @next/next/no-img-element */

/** A rider's photo, or a clear "No photo" placeholder so it's obvious they haven't added one. */
export function Avatar({ src, name, size = "md" }: { src: string | null; name?: string; size?: "sm" | "md" }) {
  const box = size === "sm" ? "h-10 w-10" : "h-12 w-12";
  if (src) {
    return <img src={src} alt={name ? `Photo of ${name}` : ""} className={`${box} shrink-0 rounded-full object-cover`} referrerPolicy="no-referrer" />;
  }
  return (
    <div
      className={`${box} flex shrink-0 flex-col items-center justify-center rounded-full bg-slate-100 text-slate-400 ring-1 ring-dashed ring-slate-300`}
      role="img"
      aria-label={name ? `${name} has no photo` : "No photo"}
    >
      <svg viewBox="0 0 24 24" className={size === "sm" ? "h-4 w-4" : "h-5 w-5"} fill="currentColor" aria-hidden>
        <path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0 2c-4.4 0-8 2.2-8 5v1.5h16V19c0-2.8-3.6-5-8-5Z" />
      </svg>
      <span className="text-[8px] font-semibold uppercase leading-none tracking-wide">No photo</span>
    </div>
  );
}

/** Small grey tag next to a rider's name when they haven't added a photo. */
export function NoPhotoTag() {
  return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">No photo yet</span>;
}

/** Small grey tag next to a rider's name when they haven't verified their boarding pass for this trip. */
/** On trips whose flight was typed in by hand, until the flight service finds it. */
export function FlightNotCheckedTag() {
  return <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Flight not checked</span>;
}

export function PassNotVerifiedTag() {
  return <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Pass not verified</span>;
}
