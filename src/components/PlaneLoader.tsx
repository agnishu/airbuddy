/** The Airbuddy plane, pointing right. */
export const PLANE_PATH =
  "M256 96c-14 0-24 12-24 26v92L104 290v40l128-38v84l-40 30v30l64-18 64 18v-30l-40-30v-84l128 38v-40L280 214v-92c0-14-10-26-24-26z";

/**
 * A small plane flying past clouds, shown while a page's data loads.
 * The same drawing is copied into public/open.html, the screen the Home Screen app opens on.
 */
export function PlaneLoader({ label = "Loading…", className = "" }: { label?: string; className?: string }) {
  return (
    <div role="status" aria-label={label} className={`flex flex-col items-center justify-center gap-3 py-16 ${className}`}>
      <svg viewBox="0 0 160 90" className="h-24 w-44 overflow-hidden" aria-hidden="true">
        <defs>
          <clipPath id="plane-loader-sky">
            <rect width="160" height="90" rx="45" />
          </clipPath>
        </defs>
        <g clipPath="url(#plane-loader-sky)">
          <rect width="160" height="90" fill="#e0f2fe" />
          <g className="cloud-drift-slow" fill="#fff">
            <ellipse cx="40" cy="24" rx="16" ry="6" />
            <ellipse cx="128" cy="30" rx="12" ry="5" />
          </g>
          <g className="cloud-drift" fill="#fff">
            <ellipse cx="96" cy="68" rx="18" ry="6" />
            <ellipse cx="20" cy="72" rx="12" ry="5" />
          </g>
          <g className="plane-fly">
            <path d="M8 49 H62" stroke="#fbbf24" strokeWidth="3" strokeLinecap="round" strokeDasharray="8 4" className="trail-dash" />
            <path d={PLANE_PATH} fill="#0369a1" transform="translate(80 46) rotate(90) scale(.13) translate(-256 -256)" />
          </g>
        </g>
      </svg>
      <p className="text-sm font-medium text-slate-500">{label}</p>
    </div>
  );
}
