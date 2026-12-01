/** Status badges on the trips list, each with its own small icon. */
export type TripStatusKind = "searching" | "matches" | "request" | "chatting" | "confirmed";

const styles: Record<TripStatusKind, string> = {
  searching: "bg-slate-100 text-slate-600",
  matches: "bg-sky-100 text-sky-800",
  request: "bg-amber-100 text-amber-800",
  chatting: "bg-violet-100 text-violet-800",
  confirmed: "bg-emerald-100 text-emerald-800",
};

function Icon({ kind }: { kind: TripStatusKind }) {
  const common = { viewBox: "0 0 24 24", className: "h-4 w-4 shrink-0", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (kind) {
    case "searching": // magnifying glass
      return (
        <svg {...common} className={`${common.className} animate-pulse`}>
          <circle cx="11" cy="11" r="6" />
          <path d="m20 20-4.5-4.5" />
        </svg>
      );
    case "matches": // two people
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3" />
          <path d="M3 20a6 6 0 0 1 12 0" />
          <circle cx="17" cy="9" r="2.5" />
          <path d="M16 14.5a5 5 0 0 1 5 5.5" />
        </svg>
      );
    case "request": // waving hand / bell
      return (
        <svg {...common}>
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
      );
    case "chatting": // speech bubble
      return (
        <svg {...common}>
          <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
        </svg>
      );
    case "confirmed": // car with tick
      return (
        <svg {...common}>
          <path d="M5 17h14M5 17v2M19 17v2M4 13l2-5a2 2 0 0 1 1.9-1.3h8.2A2 2 0 0 1 18 8l2 5v4H4z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
  }
}

export function TripStatus({ kind, label }: { kind: TripStatusKind; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${styles[kind]}`}>
      <Icon kind={kind} />
      {label}
    </span>
  );
}
