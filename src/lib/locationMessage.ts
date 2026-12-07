/**
 * A pin a rider sends in the chat: where they are, as a plain text message both riders can read
 * (no database change). The other rider opens it in Maps or copies the address into Uber as a stop.
 */
export type SharedLocation = { lat: number; lng: number; address: string | null };

const PREFIX = "📍 My location";
const MAPS = /https:\/\/maps\.google\.com\/\?q=(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)\s*$/;

export function mapsLink(lat: number, lng: number) {
  return `https://maps.google.com/?q=${lat.toFixed(5)},${lng.toFixed(5)}`;
}

/** The chat message text for a pin. */
export function locationMessage(lat: number, lng: number, address?: string | null) {
  const place = address?.trim().replace(/\s+/g, " ").slice(0, 300);
  return `${PREFIX}${place ? `: ${place}` : ""}\n${mapsLink(lat, lng)}`;
}

/** The pin in a chat message, or null for any other message. */
export function parseLocation(body: string): SharedLocation | null {
  if (!body.startsWith(PREFIX)) return null;
  const m = MAPS.exec(body);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const first = body.slice(PREFIX.length, m.index).trim();
  const address = first.startsWith(":") ? first.slice(1).trim() || null : null;
  return { lat, lng, address };
}

/** The newest pin sent by a rider the test accepts, from oldest-first messages. */
export function latestLocation(messages: { sender_id: string; kind: string; body: string }[], fromSender: (id: string) => boolean) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!fromSender(m.sender_id) || m.kind !== "text") continue;
    const pin = parseLocation(m.body);
    if (pin) return pin;
  }
  return null;
}
