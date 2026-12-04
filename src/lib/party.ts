/** "Travelling alone · 1 check-in bag", "2 people · no check-in bags" */
export function partyLabel(seats: number, bags: number) {
  const people = seats <= 1 ? "Travelling alone" : `${seats} people`;
  const luggage = bags === 0 ? "no check-in bags" : `${bags} check-in ${bags === 1 ? "bag" : "bags"}`;
  return `${people} · ${luggage}`;
}

/** A regular cab takes up to 3 riders and 4 check-in bags. */
export const REGULAR_CAB = { people: 3, bags: 4 };

/** Two parties that together need an SUV or XL instead of a regular cab. */
export function needsBiggerCar(a: { seats: number; bags: number }, b: { seats: number; bags: number }) {
  return a.seats + b.seats > REGULAR_CAB.people || a.bags + b.bags > REGULAR_CAB.bags;
}
