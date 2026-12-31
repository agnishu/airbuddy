"use client";

import { useEffect, useState } from "react";
import { PLANE_PATH } from "./PlaneLoader";

const STEPS = [
  { title: "Enter your flight number", detail: "We fill in the times." },
  { title: "Add your pickup address", detail: "Others only see your area." },
  { title: "Ask a match to share", detail: "Chat, and split the cab." },
];

const STEP_MS = 4000;

/**
 * The empty Your trips screen: a short looping animation of the three steps (flight, pickup, match),
 * in the same sky-blue and amber look as the plane loader. Tapping a step jumps to it.
 * With reduced motion the scenes are shown in their finished state.
 */
export function HowItWorks() {
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const id = setTimeout(() => setStep((s) => (s + 1) % STEPS.length), STEP_MS);
    return () => clearTimeout(id);
  }, [step, paused]);

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl bg-sky-50" aria-hidden="true">
        <svg key={step} viewBox="0 0 280 140" className="block h-auto w-full" data-scene={step + 1}>
          {step === 0 && <FlightScene />}
          {step === 1 && <PickupScene />}
          {step === 2 && <MatchScene />}
        </svg>
        <div className="absolute inset-x-0 bottom-0 h-1 bg-sky-100">
          <div
            key={`bar-${step}-${paused}`}
            className={paused ? "h-full w-full bg-sky-600" : "how-progress h-full bg-sky-600"}
            style={{ animationDuration: `${STEP_MS}ms` }}
          />
        </div>
      </div>
      <ol className="space-y-1">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <button
              type="button"
              onClick={() => {
                setStep(i);
                setPaused(true);
              }}
              aria-current={i === step ? "step" : undefined}
              className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm transition ${
                i === step ? "bg-sky-50 text-slate-900" : "text-slate-500"
              }`}
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold transition ${
                  i === step ? "bg-sky-700 text-white" : "bg-slate-100 text-slate-500"
                }`}
              >
                {i + 1}
              </span>
              <span>
                <span className="font-semibold">{s.title}.</span> {s.detail}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Clouds() {
  return (
    <>
      <g className="cloud-drift-slow" fill="#fff">
        <ellipse cx="50" cy="22" rx="18" ry="6" />
        <ellipse cx="230" cy="30" rx="14" ry="5" />
      </g>
      <g className="cloud-drift" fill="#fff" opacity=".8">
        <ellipse cx="170" cy="16" rx="12" ry="4" />
      </g>
    </>
  );
}

/** Step 1: a boarding card, the flight number types in, times appear, a plane takes off. */
function FlightScene() {
  return (
    <>
      <rect width="280" height="140" fill="#e0f2fe" />
      <Clouds />
      <g className="how-rise">
        <rect x="40" y="38" width="150" height="78" rx="10" fill="#fff" stroke="#bae6fd" />
        <rect x="40" y="38" width="150" height="18" rx="10" fill="#0369a1" />
        <rect x="40" y="48" width="150" height="8" fill="#0369a1" />
        <text x="50" y="51" fontSize="9" fontWeight="700" fill="#fff">
          BOARDING PASS
        </text>
        <text x="50" y="72" fontSize="8" fill="#64748b">
          Flight
        </text>
        <text x="50" y="88" fontSize="15" fontWeight="800" fill="#0f172a" className="how-type" style={{ animationDelay: "0.5s" }}>
          6E 2134
        </text>
        <g className="how-fade" style={{ animationDelay: "1.5s" }}>
          <text x="50" y="106" fontSize="9" fontWeight="600" fill="#334155">
            BLR 7:15 AM → DEL 10:05 AM
          </text>
        </g>
        <g className="how-pop" style={{ animationDelay: "1.9s" }}>
          <circle cx="170" cy="80" r="10" fill="#16a34a" />
          <path d="m165 80 3.5 3.5 6.5-7" stroke="#fff" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </g>
      <path d="M196 122 H272" stroke="#94a3b8" strokeWidth="2" strokeDasharray="6 5" />
      <g className="how-takeoff" style={{ animationDelay: "2.2s" }}>
        <path d={PLANE_PATH} fill="#0369a1" transform="translate(214 114) rotate(90) scale(.08) translate(-256 -256)" />
      </g>
    </>
  );
}

/** Step 2: a street map, a pin drops on home, only the area name shows to others. */
function PickupScene() {
  return (
    <>
      <rect width="280" height="140" fill="#f1f5f9" />
      <g stroke="#fff" strokeWidth="9" strokeLinecap="round">
        <path d="M-10 46 H290" />
        <path d="M-10 104 H290" />
        <path d="M70 -10 V150" />
        <path d="M200 -10 V150" />
        <path d="M120 46 L170 104" />
      </g>
      <rect x="84" y="58" width="26" height="34" rx="4" fill="#dcfce7" />
      <rect x="214" y="12" width="40" height="24" rx="4" fill="#dcfce7" />
      <rect x="10" y="114" width="44" height="20" rx="4" fill="#e0e7ff" />
      <circle cx="140" cy="62" r="40" fill="#0369a1" fillOpacity=".12" stroke="#0369a1" strokeOpacity=".3" strokeDasharray="4 4" className="how-ripple" style={{ animationDelay: "0.9s" }} />
      <ellipse cx="140" cy="81" rx="7" ry="2.5" fill="#0f172a" fillOpacity=".2" className="how-fade" style={{ animationDelay: "0.6s" }} />
      <g className="how-drop" style={{ animationDelay: "0.2s" }}>
        <path d="M140 80c-8-10-14-17-14-24a14 14 0 0 1 28 0c0 7-6 14-14 24z" fill="#0369a1" />
        <circle cx="140" cy="56" r="5.5" fill="#fff" />
      </g>
      <g className="how-pop" style={{ animationDelay: "1.4s" }}>
        <rect x="160" y="62" width="92" height="24" rx="12" fill="#fff" stroke="#cbd5e1" />
        <circle cx="174" cy="74" r="4" fill="#fbbf24" />
        <text x="183" y="78" fontSize="10" fontWeight="700" fill="#0f172a">
          Koramangala
        </text>
      </g>
    </>
  );
}

/** Step 3: two riders' routes meet, one cab drives to the airport, the fare splits in two. */
function MatchScene() {
  return (
    <>
      <rect width="280" height="140" fill="#e0f2fe" />
      <Clouds />
      <Person x={26} y={40} fill="#0369a1" />
      <Person x={26} y={112} fill="#f59e0b" />
      <path d="M40 40 C80 40 90 76 130 76" stroke="#0369a1" strokeWidth="3" fill="none" strokeDasharray="120" className="how-draw" style={{ animationDelay: "0.2s" }} />
      <path d="M40 112 C80 112 90 76 130 76" stroke="#fbbf24" strokeWidth="3" fill="none" strokeDasharray="120" className="how-draw" style={{ animationDelay: "0.2s" }} />
      <path d="M130 76 H236" stroke="#94a3b8" strokeWidth="2" strokeDasharray="5 5" className="how-fade" style={{ animationDelay: "1s" }} />
      <g className="how-pop" style={{ animationDelay: "0.9s" }}>
        <rect x="70" y="10" width="54" height="18" rx="9" fill="#fff" />
        <text x="78" y="22" fontSize="8.5" fontWeight="600" fill="#0f172a">
          Share? 🙂
        </text>
      </g>
      <g className="how-pop" style={{ animationDelay: "1.3s" }}>
        <rect x="70" y="118" width="46" height="18" rx="9" fill="#0369a1" />
        <text x="78" y="130" fontSize="8.5" fontWeight="600" fill="#fff">
          Sure! 👍
        </text>
      </g>
      <g className="how-drive" style={{ animationDelay: "1.6s" }}>
        <rect x="118" y="66" width="34" height="14" rx="5" fill="#fbbf24" />
        <path d="M124 66 l5 -7 h12 l5 7z" fill="#fde68a" />
        <circle cx="126" cy="81" r="3.5" fill="#0f172a" />
        <circle cx="144" cy="81" r="3.5" fill="#0f172a" />
      </g>
      <g>
        <rect x="240" y="56" width="30" height="34" rx="4" fill="#fff" stroke="#bae6fd" />
        <path d={PLANE_PATH} fill="#0369a1" transform="translate(255 72) rotate(45) scale(.045) translate(-256 -256)" />
      </g>
      <g className="how-pop" style={{ animationDelay: "2.7s" }}>
        <rect x="178" y="98" width="74" height="22" rx="11" fill="#16a34a" />
        <text x="188" y="113" fontSize="10" fontWeight="700" fill="#fff">
          ₹600 each
        </text>
      </g>
    </>
  );
}

function Person({ x, y, fill }: { x: number; y: number; fill: string }) {
  return (
    <g className="how-pop">
      <circle cx={x} cy={y} r="12" fill="#fff" />
      <circle cx={x} cy={y - 3} r="4" fill={fill} />
      <path d={`M${x - 7} ${y + 8}a7 6 0 0 1 14 0z`} fill={fill} />
    </g>
  );
}
