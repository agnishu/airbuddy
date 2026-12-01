/** "Travelling alone · 1 check-in bag", "2 people · no check-in bags" */
export function partyLabel(seats: number, bags: number) {
  const people = seats <= 1 ? "Travelling alone" : `${seats} people`;
  const luggage = bags === 0 ? "no check-in bags" : `${bags} check-in ${bags === 1 ? "bag" : "bags"}`;
  return `${people} · ${luggage}`;
}
