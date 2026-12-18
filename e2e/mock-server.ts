// Stand-in for the outside services the app calls (SMS codes, Google Maps, flight data, bot check),
// used only by the end-to-end tests. The app sends these calls here when E2E_MOCK_URL is set
// (see src/lib/externalUrl.ts): /<real host>/<real path>.
//
// Run on its own: node --experimental-strip-types e2e/mock-server.ts
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { FLIGHTS, OTP_CODE, PLACES } from "./fixtures.ts";

const PORT = Number(process.env.MOCK_PORT ?? 4010);

// VerifyNow: which number each code was sent to.
const sent = new Map<string, string>();
let nextVerification = 1000;
// eKYC Now DigiLocker: where to send each rider back, and which links the rider allowed.
const digilocker = new Map<string, { back: string; allowed: boolean }>();
let nextDigilocker = 5000;
// 2Factor: the session ids handed out.
const twoFactorSessions = new Set<string>();

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
}

/** AeroDataBox's shape: times as "2026-12-02 04:30Z". */
function aeroEnd(iata: string, isoTime: string, terminal?: string) {
  const airports: Record<string, { name: string; city: string; country: string; lat: number; lon: number }> = {
    BLR: { name: "Bengaluru Kempegowda", city: "Bengaluru", country: "IN", lat: 13.1986, lon: 77.7066 },
    DEL: { name: "Delhi Indira Gandhi", city: "Delhi", country: "IN", lat: 28.5562, lon: 77.1 },
    BOM: { name: "Mumbai Chhatrapati Shivaji", city: "Mumbai", country: "IN", lat: 19.0896, lon: 72.8656 },
    NMI: { name: "Navi Mumbai International", city: "Navi Mumbai", country: "IN", lat: 18.99, lon: 73.07 },
    HYD: { name: "Hyderabad Rajiv Gandhi", city: "Hyderabad", country: "IN", lat: 17.2403, lon: 78.4294 },
    LHR: { name: "London Heathrow", city: "London", country: "GB", lat: 51.47, lon: -0.4543 },
  };
  const a = airports[iata];
  return {
    airport: { iata, name: a.name, shortName: a.name.split(" ").slice(1).join(" ") || a.name, municipalityName: a.city, countryCode: a.country, location: { lat: a.lat, lon: a.lon } },
    scheduledTime: { utc: isoTime.replace("T", " ").replace(/:00\.000Z$/, "Z") },
    ...(terminal ? { terminal } : {}),
  };
}

function flightsFor(number: string, date: string) {
  const flight = FLIGHTS[number.replace(/\s/g, "").toUpperCase()];
  if (!flight) return null;
  return flight.legs.map((leg) => ({
    number: flight.display,
    status: "Expected",
    airline: { name: flight.airline },
    departure: aeroEnd(leg.from, new Date(`${date}T${leg.departs}:00+05:30`).toISOString(), leg.terminal),
    arrival: aeroEnd(leg.to, new Date(new Date(`${date}T${leg.departs}:00+05:30`).getTime() + leg.minutes * 60_000).toISOString()),
  }));
}

/** "2026-12-16T04:30:00.000Z" as AeroDataBox's local IST time: "2026-12-16 10:00+05:30". */
function istLocal(iso: string) {
  const d = new Date(Date.parse(iso) + 330 * 60_000).toISOString();
  return `${d.slice(0, 10)} ${d.slice(11, 16)}+05:30`;
}

/**
 * An airport board (FIDS, withLeg=true) for /flights/airports/iata/<code>/<from>/<to>: every fixture
 * leg that leaves (Departure) or lands (Arrival) there in the window, plus a codeshare and a cargo flight.
 */
function boardFor(code: string, from: string, to: string, direction: string) {
  const date = from.slice(0, 10);
  const start = Date.parse(`${from}:00+05:30`);
  const end = Date.parse(`${to}:59+05:30`);
  const withLocal = (iata: string, iso: string, terminal?: string) => {
    const e = aeroEnd(iata, iso, terminal) as { scheduledTime: { utc: string; local?: string } };
    e.scheduledTime.local = istLocal(iso);
    return e;
  };
  const rows: unknown[] = [];
  for (const flight of Object.values(FLIGHTS)) {
    for (const leg of flight.legs) {
      const dep = new Date(`${date}T${leg.departs}:00+05:30`).toISOString();
      const arr = new Date(Date.parse(dep) + leg.minutes * 60_000).toISOString();
      const here = direction === "Departure" ? leg.from : leg.to;
      const at = Date.parse(direction === "Departure" ? dep : arr);
      if (here !== code || at < start || at > end) continue;
      const row = {
        number: flight.display,
        status: "Expected",
        codeshareStatus: "IsOperator",
        isCargo: false,
        airline: { name: flight.airline, iata: flight.display.slice(0, 2) },
        departure: withLocal(leg.from, dep, leg.terminal),
        arrival: withLocal(leg.to, arr),
      };
      rows.push(row);
      if (flight.display === "6E 2131") {
        rows.push({ ...row, number: "QR 4774", codeshareStatus: "IsCodeshared", airline: { name: "Qatar Airways", iata: "QR" } });
        rows.push({ ...row, number: "FX 5000", isCargo: true, airline: { name: "FedEx", iata: "FX" } });
      }
    }
  }
  // Only on the board, never by number: picking it proves the board's own copy is used.
  if (code === "BLR" && direction === "Departure") {
    const dep = new Date(`${date}T14:30:00+05:30`).toISOString();
    if (Date.parse(dep) >= start && Date.parse(dep) <= end) {
      const arr = new Date(Date.parse(dep) + 75 * 60_000).toISOString();
      // The board's own airport comes without its details, as the flight service may send it.
      const own = withLocal("BLR", dep, "1") as Record<string, unknown>;
      delete own.airport;
      rows.push({
        number: "SG 8169",
        status: "Expected",
        codeshareStatus: "IsOperator",
        isCargo: false,
        airline: { name: "SpiceJet", iata: "SG" },
        departure: own,
        arrival: withLocal("HYD", arr),
      });
    }
  }
  return direction === "Departure" ? { departures: rows } : { arrivals: rows };
}

function placeComponents(p: (typeof PLACES)[number]) {
  return [
    { longText: p.area, types: ["sublocality_level_1", "sublocality"] },
    ...(p.neighbourhood ? [{ longText: p.neighbourhood, types: ["neighborhood"] }] : []),
    { longText: p.city, types: ["locality"] },
  ];
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  const [, host, ...rest] = url.pathname.split("/");
  const path = "/" + rest.join("/");
  const q = url.searchParams;

  // --- DigiLocker's own consent page (the browser comes here): allow, then go back to the app ---
  if (host === "digilocker") {
    const link = digilocker.get(q.get("ref") ?? "");
    if (!link) return json(res, 404, { message: "unknown link" });
    link.allowed = true;
    res.writeHead(302, { Location: link.back });
    return res.end();
  }

  // --- Message Central eKYC Now (DigiLocker Aadhaar), wrapped like their PAN sample answer ---
  if (host === "ekyc.messagecentral.com") {
    if (req.headers["api_key"] !== "Bearer mock" || req.headers["customer_id"] !== "mock") return json(res, 401, { api_status: "FAILED", message: "Unauthorized" });
    const wrap = (data: unknown) => json(res, 200, { api_status: "SUCCESS", api_data: { response_code: 200, api_data: data } });
    if (path === "/ekycbusiness/api/v1/aadhaar/digilocker-url" && req.method === "POST") {
      const body = await readBody(req);
      const ref = String(nextDigilocker++);
      digilocker.set(ref, { back: String(body.redirection_url), allowed: false });
      return wrap({ reference_id: Number(ref), url: `http://127.0.0.1:${PORT}/digilocker/consent?ref=${ref}`, status: "PENDING" });
    }
    const link = digilocker.get(q.get("reference_id") ?? "");
    if (path === "/ekycbusiness/api/v1/aadhaar/url-status") return link ? wrap({ status: link.allowed ? "AUTHENTICATED" : "PENDING" }) : json(res, 404, { message: "not found" });
    if (path === "/ekycbusiness/api/v1/aadhaar/get-document") {
      if (!link?.allowed) return json(res, 400, { message: "not authenticated" });
      return wrap({ name: "RAVI KUMAR SHARMA", gender: "M", dob: "01-01-1990", uid: "xxxxxxxx1234", photo_link: "https://example.invalid/p.jpg" });
    }
  }

  // --- Message Central VerifyNow (SMS login codes) ---
  if (host === "cpaas.messagecentral.com") {
    if (path === "/auth/v1/authentication/token") return json(res, 200, { responseCode: 200, token: "mock-token" });
    if (path === "/verification/v3/send") {
      const id = String(nextVerification++);
      sent.set(id, q.get("mobileNumber") ?? "");
      return json(res, 200, { responseCode: 200, data: { verificationId: id, mobileNumber: q.get("mobileNumber") } });
    }
    if (path === "/verification/v3/validateOtp") {
      const mobile = sent.get(q.get("verificationId") ?? "");
      if (mobile && q.get("code") === OTP_CODE) {
        return json(res, 200, { responseCode: 200, data: { verificationStatus: "VERIFICATION_COMPLETED", mobileNumber: mobile } });
      }
      return json(res, 400, { responseCode: 702, data: { responseCode: "702", verificationStatus: "VERIFICATION_FAILED" } });
    }
  }

  // --- 2Factor (SMS login codes): /API/V1/<key>/SMS/<+91number>/AUTOGEN[/<template>] and /SMS/VERIFY/<session>/<code> ---
  if (host === "2factor.in") {
    const m = path.match(/^\/API\/V1\/([^/]+)\/SMS\/(.+)$/);
    if (m && decodeURIComponent(m[1]) !== "mock") return json(res, 200, { Status: "Error", Details: "Invalid API Key" });
    const verify = m?.[2].match(/^VERIFY\/([^/]+)\/([^/]+)$/);
    if (verify) {
      if (!twoFactorSessions.has(verify[1])) return json(res, 200, { Status: "Error", Details: "Invalid API / SessionId Combination - No Entry Exists" });
      return json(res, 200, verify[2] === OTP_CODE ? { Status: "Success", Details: "OTP Matched" } : { Status: "Error", Details: "OTP Mismatch" });
    }
    const send = m?.[2].match(/^([^/]+)\/AUTOGEN(\/[^/]+)?$/);
    if (send) {
      if (!/^(\+91)?\d{10}$/.test(decodeURIComponent(send[1]))) return json(res, 200, { Status: "Error", Details: "Invalid Phone Number - Length Mismatch(Expected: 10)" });
      const session = `mock-2f-${nextVerification++}`;
      twoFactorSessions.add(session);
      return json(res, 200, { Status: "Success", Details: session });
    }
  }

  // --- Cloudflare Turnstile (bot check) ---
  if (host === "challenges.cloudflare.com") return json(res, 200, { success: true });

  // --- AeroDataBox (flight lookup) ---
  if (host === "aerodatabox.p.rapidapi.com") {
    const b = path.match(/^\/flights\/airports\/iata\/([A-Z]{3})\/([\dT:-]{16})\/([\dT:-]{16})$/);
    if (b) return json(res, 200, boardFor(b[1], b[2], b[3], q.get("direction") ?? "Both"));
    const m = path.match(/^\/flights\/number\/([^/]+)\/(\d{4}-\d{2}-\d{2})$/);
    if (m) {
      const number = decodeURIComponent(m[1]).toUpperCase();
      if (number === "6E999") return json(res, 429, { message: "Too many requests" });
      const flights = flightsFor(number, m[2]);
      if (!flights) {
        res.writeHead(204);
        return res.end();
      }
      return json(res, 200, flights);
    }
  }

  // --- Google Places API (new): address search ---
  if (host === "places.googleapis.com") {
    if (path === "/v1/places:autocomplete") {
      const { input = "" } = await readBody(req);
      const words = String(input).toLowerCase();
      const found = PLACES.filter((p) => `${p.main} ${p.secondary}`.toLowerCase().includes(words));
      return json(res, 200, {
        suggestions: found.map((p) => ({
          placePrediction: { placeId: p.id, text: { text: `${p.main}, ${p.secondary}` }, structuredFormat: { mainText: { text: p.main }, secondaryText: { text: p.secondary } } },
        })),
      });
    }
    if (path === "/v1/places:searchText") return json(res, 200, { places: [{ location: { latitude: 13.1986, longitude: 77.7066 } }] });
    const detail = path.match(/^\/v1\/places\/(.+)$/);
    if (detail) {
      const p = PLACES.find((x) => x.id === decodeURIComponent(detail[1]));
      if (!p) return json(res, 404, { error: { status: "NOT_FOUND", message: "Place not found" } });
      return json(res, 200, {
        formattedAddress: `${p.main}, ${p.secondary}`,
        location: { latitude: p.lat, longitude: p.lng },
        addressComponents: placeComponents(p),
      });
    }
  }

  // --- Google Geocoding API: current location to address ---
  if (host === "maps.googleapis.com" && path === "/maps/api/geocode/json") {
    const [lat, lng] = (q.get("latlng") ?? "0,0").split(",").map(Number);
    const nearest = [...PLACES].sort((a, b) => Math.hypot(a.lat - lat, a.lng - lng) - Math.hypot(b.lat - lat, b.lng - lng))[0];
    return json(res, 200, {
      status: "OK",
      results: [
        {
          formatted_address: `${nearest.main}, ${nearest.secondary}`,
          address_components: placeComponents(nearest).map((c) => ({ long_name: c.longText, types: c.types })),
        },
      ],
    });
  }

  // --- OpenStreetMap: only used when Google has no answer ---
  if (host === "nominatim.openstreetmap.org") return json(res, 200, {});

  // Anything else is a call the tests didn't expect: fail loudly so it gets noticed.
  console.error(`[mock] unexpected ${req.method} ${url.pathname}${url.search}`);
  json(res, 404, { error: `mock server has no stand-in for ${host}${path}` });
});

server.listen(PORT, "127.0.0.1", () => console.log(`[mock] outside services stand-in on http://127.0.0.1:${PORT}`));
