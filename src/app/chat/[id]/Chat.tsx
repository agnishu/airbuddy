"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { LocalTime } from "@/components/LocalTime";
import { friendlyError } from "@/lib/friendlyError";
import { parseLocation } from "@/lib/locationMessage";
import { flushNotifications } from "@/lib/notifyClient";
import { createClient } from "@/lib/supabase/client";
import { PinCard, sendMyLocation } from "./PinCard";

export type Plan = {
  pickup: string;
  time: string;
  booker: "proposer" | "partner";
  split: string;
  /** Trips from the airport: where each rider gets dropped, shared by the riders. */
  drops?: string;
};

export type Message = {
  id: string;
  sender_id: string;
  kind: "text" | "plan";
  body: string;
  plan: Plan | null;
  plan_status: "proposed" | "accepted" | "superseded" | null;
  created_at: string;
  /** Only on this phone: shown straight away while it saves ("sending"), or if saving failed. */
  local?: "sending" | "failed";
};

const PLANNING_REPLIES = ["Hi! Happy to share.", "Where should we meet?", "What time works for you?", "Sounds good!"];
const RIDE_DAY_REPLIES = ["I'm at the pickup point", "Running 10 min late", "Where exactly are you?", "Sounds good!"];
/** Within this long of the ride, quick replies switch to on-the-day ones. */
const RIDE_DAY_MS = 3 * 3_600_000;

function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function Chat({
  requestId,
  userId,
  initialMessages,
  confirmed,
  partnerName,
  defaultTime,
  fromAirport,
}: {
  requestId: string;
  userId: string;
  initialMessages: Message[];
  confirmed: boolean;
  partnerName: string;
  defaultTime: string;
  fromAirport: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [messages, setMessages] = useState(initialMessages);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const [pickup, setPickup] = useState("");
  const [time, setTime] = useState(() => toLocalInput(defaultTime));
  const [booker, setBooker] = useState<Plan["booker"]>("proposer");
  const [drops, setDrops] = useState("");
  const [askLocation, setAskLocation] = useState(false);
  /** A plan being sent or accepted, so its button shows it was tapped. */
  const [planBusy, setPlanBusy] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  /** Numbers messages shown before they're saved. */
  const localCount = useRef(0);
  // Read once on load; quick replies don't need to change while the chat is open.
  const [rideDay] = useState(() => new Date(defaultTime).getTime() - Date.now() < RIDE_DAY_MS);
  const quickReplies = rideDay ? RIDE_DAY_REPLIES : PLANNING_REPLIES;

  // New messages and plan updates arrive live.
  useEffect(() => {
    const channel = supabase
      .channel(`chat-${requestId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `request_id=eq.${requestId}` }, (payload) => {
        const row = payload.new as Message;
        setMessages((prev) => {
          const others = prev.filter((m) => m.id !== row.id);
          return [...others, row].sort((a, b) => a.created_at.localeCompare(b.created_at));
        });
        // A new pin changes the "add a stop in Uber" reminder above the chat.
        if (payload.eventType === "INSERT" && parseLocation(row.body ?? "")) router.refresh();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "match_requests", filter: `id=eq.${requestId}` }, () =>
        router.refresh(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, requestId, router]);

  // Braces matter: newer browsers return a Promise from scrollIntoView, and React would call it as a clean-up.
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  /**
   * Shows the message straight away, like WhatsApp, then saves it. If saving fails it stays on
   * screen marked "Not sent" with a tap to try again.
   */
  async function send(body: string, retryId?: string) {
    const trimmed = body.trim().slice(0, 1000);
    if (!trimmed) return;
    setError(null);
    if (!retryId) setText("");
    const tempId = retryId ?? `local-${++localCount.current}`;
    const draft: Message = {
      id: tempId,
      sender_id: userId,
      kind: "text",
      body: trimmed,
      plan: null,
      plan_status: null,
      created_at: new Date().toISOString(),
      local: "sending",
    };
    setMessages((prev) => [...prev.filter((m) => m.id !== tempId), draft]);
    const { data, error } = await supabase
      .from("messages")
      .insert({ request_id: requestId, sender_id: userId, body: trimmed })
      .select("id, sender_id, kind, body, plan, plan_status, created_at")
      .single<Message>();
    if (error || !data) {
      setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, local: "failed" } : m)));
      return;
    }
    flushNotifications();
    // The live update may have brought the saved message in already.
    setMessages((prev) => {
      const rest = prev.filter((m) => m.id !== tempId);
      return rest.some((m) => m.id === data.id) ? rest : [...rest, data];
    });
  }

  async function shareLocation() {
    setLocating(true);
    setError(null);
    const problem = await sendMyLocation(supabase, requestId, userId);
    setLocating(false);
    if (problem) return setError(problem);
    setAskLocation(false);
    router.refresh();
  }

  async function proposePlan(e: React.FormEvent) {
    e.preventDefault();
    if (planBusy) return;
    const plan: Plan = {
      pickup: pickup.trim().slice(0, 200),
      time: new Date(time).toISOString(),
      booker,
      split: "50/50",
      ...(fromAirport && drops.trim() ? { drops: drops.trim().slice(0, 300) } : {}),
    };
    setPlanBusy("new");
    const { error } = await supabase.rpc("propose_plan", { p_request_id: requestId, p_plan: plan });
    setPlanBusy(null);
    if (error) return setError(friendlyError(error.message));
    flushNotifications();
    setPlanOpen(false);
    router.refresh();
  }

  async function acceptPlan(messageId: string) {
    if (planBusy) return;
    setPlanBusy(messageId);
    const { error } = await supabase.rpc("accept_plan", { p_message_id: messageId });
    setPlanBusy(null);
    if (error) return setError(friendlyError(error.message));
    flushNotifications();
    router.refresh();
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 space-y-2 overflow-y-auto px-4 py-4">
        {messages.length === 0 && (
          <p className="text-center text-sm text-slate-500">
            Say hi to {partnerName} and agree where to meet. Keep chatting here; there&apos;s no need to share your number.
          </p>
        )}
        {messages.map((m) => {
          const mine = m.sender_id === userId;
          if (m.kind === "plan" && m.plan) {
            const bookerName = (m.plan.booker === "proposer") === mine ? "You" : partnerName;
            return (
              <div key={m.id} className={`card space-y-1 text-sm ${m.plan_status === "superseded" ? "opacity-50" : ""}`}>
                <p className="font-semibold">{mine ? "You proposed a ride plan" : `${partnerName} proposed a ride plan`}</p>
                <p>Pickup: {m.plan.pickup}</p>
                {/* LocalTime, not toLocaleString: the server only knows UTC, so a plain format didn't match the
                    phone's and React threw away the page (hydration error #418). */}
                <p>
                  Time: <LocalTime iso={m.plan.time} />
                </p>
                <p>Books the cab: {bookerName}</p>
                {m.plan.drops && <p>Drop-offs: {m.plan.drops}</p>}
                <p>Fare split: {m.plan.split}</p>
                {m.plan_status === "accepted" && <p className="font-semibold text-emerald-700">Accepted</p>}
                {m.plan_status === "superseded" && <p className="text-slate-500">Replaced by a newer plan</p>}
                {m.plan_status === "proposed" && !mine && !confirmed && (
                  <button onClick={() => acceptPlan(m.id)} disabled={planBusy !== null} className="btn-primary mt-2 w-full">
                    {planBusy === m.id ? "Accepting…" : "Accept plan"}
                  </button>
                )}
                {m.plan_status === "proposed" && mine && <p className="text-slate-500">Waiting for {partnerName} to accept</p>}
              </div>
            );
          }
          const pin = m.kind === "text" ? parseLocation(m.body) : null;
          if (pin) {
            return (
              <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                <div className="w-[80%] max-w-xs">
                  <PinCard pin={pin} label={mine ? "You shared your location" : `${partnerName}'s location`} />
                </div>
                <span className="mt-0.5 px-1 text-[11px] text-slate-400">
                  <LocalTime iso={m.created_at} withDate={false} />
                </span>
              </div>
            );
          }
          return (
            <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
              <p
                className={`max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${m.local === "failed" ? "bg-red-700 text-white" : mine ? "bg-sky-700 text-white" : "bg-white shadow-sm"} ${m.local === "sending" ? "opacity-70" : ""}`}
              >
                {m.body}
              </p>
              {m.local === "failed" ? (
                <button type="button" onClick={() => send(m.body, m.id)} className="mt-0.5 px-1 text-xs font-medium text-red-700">
                  Not sent. Tap to try again
                </button>
              ) : m.local === "sending" ? (
                <span className="mt-0.5 px-1 text-[11px] text-slate-400">Sending…</span>
              ) : (
                /* LocalTime: a plain format ran on the server in UTC, so chats opened showing UTC times. */
                <span className="mt-0.5 px-1 text-[11px] text-slate-400">
                  <LocalTime iso={m.created_at} withDate={false} />
                </span>
              )}
            </div>
          );
        })}
        <div ref={bottom} />
      </div>

      {error && <p className="mx-4 mb-2 rounded-xl bg-red-50 p-2 text-sm text-red-700">{error}</p>}

      {!confirmed &&
        (planOpen ? (
          <form onSubmit={proposePlan} className="mx-4 mb-3 space-y-3 card">
            <p className="font-semibold">Propose a ride plan</p>
            <div>
              <label className="label" htmlFor="pickup">
                Pickup point
              </label>
              <input id="pickup" className="field" value={pickup} onChange={(e) => setPickup(e.target.value)} placeholder={fromAirport ? "e.g. Arrivals, pillar 5" : "e.g. Indiranagar metro, gate 2"} required />
            </div>
            <div>
              <label className="label" htmlFor="ptime">
                Pickup time
              </label>
              <input id="ptime" type="datetime-local" className="field" value={time} onChange={(e) => setTime(e.target.value)} required />
            </div>
            <div>
              <label className="label" htmlFor="booker">
                Who books the cab?
              </label>
              <select id="booker" className="field" value={booker} onChange={(e) => setBooker(e.target.value as Plan["booker"])}>
                <option value="proposer">I will</option>
                <option value="partner">{partnerName}</option>
              </select>
            </div>
            {fromAirport && (
              <div>
                <label className="label" htmlFor="drops">
                  Drop-off points
                </label>
                <input id="drops" className="field" value={drops} onChange={(e) => setDrops(e.target.value)} placeholder="e.g. Me: Domlur flyover, then you: 12th Main" maxLength={300} />
                <p className="mt-1 text-xs text-slate-500">Only what you both agree to share. Whoever books adds the first drop-off as a stop in Uber.</p>
              </div>
            )}
            <p className="text-sm text-slate-500">The fare is split 50/50.</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setPlanOpen(false)} className="btn-secondary">
                Back
              </button>
              <button className="btn-primary" disabled={planBusy !== null}>
                {planBusy === "new" ? "Sending…" : "Send plan"}
              </button>
            </div>
          </form>
        ) : (
          <div className="px-4 pb-2">
            <button onClick={() => setPlanOpen(true)} className="btn-secondary w-full">
              Propose a ride plan
            </button>
          </div>
        ))}

      {/* Quick replies and the message box stay together at the bottom of the screen. */}
      <div className="sticky bottom-0 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]">
        {askLocation && (
          <div className="mx-4 mt-2 space-y-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-950">
            <p>
              Send {partnerName} where you are right now? They&apos;ll get a map pin they can add as a stop in Uber.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setAskLocation(false)} className="btn-secondary py-1.5 text-sm">
                Not now
              </button>
              <button type="button" onClick={shareLocation} disabled={locating} className="btn-primary py-1.5 text-sm">
                {locating ? "Finding you…" : "Send location"}
              </button>
            </div>
          </div>
        )}
        <div className="flex gap-2 overflow-x-auto px-4 pt-2">
          <button
            type="button"
            onClick={() => setAskLocation(true)}
            className="flex shrink-0 items-center gap-1 rounded-full border border-sky-300 bg-sky-50 px-3.5 py-2 text-sm font-medium text-sky-900 hover:bg-sky-100"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 text-red-600" fill="currentColor" aria-hidden>
              <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
            </svg>
            Send my location
          </button>
          {quickReplies.map((q) => (
            <button key={q} onClick={() => send(q)} className="shrink-0 rounded-full border border-slate-300 bg-white px-3.5 py-2 text-sm hover:bg-slate-50">
              {q}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
          className="flex gap-2 px-4 py-3"
        >
          <label htmlFor="message" className="sr-only">
            Message {partnerName}
          </label>
          <input id="message" className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${partnerName}`} maxLength={1000} />
          <button className="btn-primary" disabled={!text.trim()}>
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
