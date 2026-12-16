// Made-up data the stand-in services answer with. Shared by the mock server and the tests.

/** The SMS code the stand-in VerifyNow accepts for every number. */
export const OTP_CODE = "123456";

type Leg = { from: string; to: string; departs: string; minutes: number; terminal?: string };

/** Flights the stand-in AeroDataBox knows, on any date. Times are India time (IST). */
export const FLIGHTS: Record<string, { display: string; airline: string; legs: Leg[] }> = {
  // One leg, Bengaluru to Delhi, mid-morning: "Leave home at" becomes 07:30.
  "6E2131": { display: "6E 2131", airline: "IndiGo", legs: [{ from: "BLR", to: "DEL", departs: "10:00", minutes: 165, terminal: "1" }] },
  // A through flight with two routes under one number, so the rider has to pick theirs.
  AI101: {
    display: "AI 101",
    airline: "Air India",
    legs: [
      { from: "BLR", to: "DEL", departs: "06:00", minutes: 170, terminal: "2" },
      { from: "DEL", to: "LHR", departs: "11:00", minutes: 600, terminal: "3" },
    ],
  },
  // Mumbai to Bengaluru, for trips from the airport.
  "6E5310": { display: "6E 5310", airline: "IndiGo", legs: [{ from: "BOM", to: "BLR", departs: "09:00", minutes: 105, terminal: "1" }] },
  // Navi Mumbai to Bengaluru: Mumbai's second airport, for the two-airport flight board.
  QP1402: { display: "QP 1402", airline: "Akasa Air", legs: [{ from: "NMI", to: "BLR", departs: "08:20", minutes: 100, terminal: "1" }] },
};
// "6E999" makes the stand-in answer "too many requests"; any other number answers "no such flight".

/**
 * Addresses the stand-in Google address search knows. Riders are deleted after each test, so trips
 * from different tests never match each other. Whitefield is more than 5 km from Koramangala.
 */
export const PLACES = [
  { id: "place-indiranagar", main: "100 Feet Road", secondary: "Indiranagar, Bengaluru", area: "Indiranagar", neighbourhood: "HAL 2nd Stage", city: "Bengaluru", lat: 12.9719, lng: 77.6412 },
  { id: "place-koramangala-a", main: "80 Feet Road", secondary: "Koramangala 4th Block, Bengaluru", area: "Koramangala", city: "Bengaluru", lat: 12.9352, lng: 77.6245 },
  { id: "place-koramangala-b", main: "Sony World Junction", secondary: "Koramangala, Bengaluru", area: "Koramangala", city: "Bengaluru", lat: 12.9372, lng: 77.6268 },
  { id: "place-whitefield", main: "ITPL Main Road", secondary: "Whitefield, Bengaluru", area: "Whitefield", city: "Bengaluru", lat: 12.9855, lng: 77.7369 },
  { id: "place-jayanagar", main: "11th Main Road", secondary: "Jayanagar 4th Block, Bengaluru", area: "Jayanagar", city: "Bengaluru", lat: 12.925, lng: 77.5838 },
  { id: "place-hebbal", main: "Bellary Road", secondary: "Hebbal, Bengaluru", area: "Hebbal", city: "Bengaluru", lat: 13.0358, lng: 77.597 },
  { id: "place-malleshwaram", main: "Sampige Road", secondary: "Malleshwaram, Bengaluru", area: "Malleshwaram", city: "Bengaluru", lat: 13.0035, lng: 77.5709 },
] as { id: string; main: string; secondary: string; area: string; neighbourhood?: string; city: string; lat: number; lng: number }[];

/** Coordinates for "Use my current location" (the stand-in Geocoding API answers with the nearest place). */
export const HEBBAL_GPS = { latitude: 13.0359, longitude: 77.5971 };
