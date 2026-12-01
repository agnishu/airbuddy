/** Airport search by code, city or name, over the bundled OurAirports list (Indian airports ranked first). */

/** [IATA code, airport name, city, country code, other names] */
export type AirportRow = [string, string, string, string, string];
export type Airport = { iata: string; name: string; city: string; country: string };

function norm(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function searchAirports(rows: AirportRow[], query: string, limit = 8): Airport[] {
  const q = norm(query);
  if (q.length < 2) return [];
  const scored: { row: AirportRow; score: number }[] = [];
  for (const row of rows) {
    const [iata, name, city, country, other] = row;
    const code = iata.toLowerCase();
    const c = norm(city);
    const n = norm(name);
    const words = `${c} ${n} ${norm(other)}`.split(" ");
    let score: number;
    if (code === q) score = 0;
    else if (c === q || c.startsWith(`${q} `)) score = 1;
    else if (c.startsWith(q)) score = 2;
    else if (words.some((w) => w === q)) score = 3;
    else if (words.some((w) => w.startsWith(q))) score = 4;
    else if (n.includes(q) || c.includes(q)) score = 5;
    else continue;
    // Riders are mostly in India; big airports beat small ones with similar names.
    if (country !== "IN") score += 0.5;
    if (/international/i.test(name)) score -= 0.2;
    scored.push({ row, score });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.row[0].localeCompare(b.row[0]))
    .slice(0, limit)
    .map(({ row: [iata, name, city, country] }) => ({ iata, name, city, country }));
}
