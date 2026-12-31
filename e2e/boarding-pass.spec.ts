import { readFileSync } from "node:fs";
import { prepareZXingModule, writeBarcode } from "zxing-wasm/writer";
import { addTripToAirport, expect, test, tomorrow } from "./helpers";

prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(readFileSync("node_modules/zxing-wasm/dist/writer/zxing_writer.wasm")).buffer }, fireImmediately: true });

/** Day of the year, as boarding passes print the flight date. */
function julian(isoDate: string) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  return Math.round((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000) + 1;
}

/** The date n days after an ISO date, as an ISO date. */
function daysAfter(isoDate: string, n: number) {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** A PNG of a boarding pass barcode (IATA BCBP in PDF417), like a screenshot from the airline app. */
async function boardingPassImage(name: string, flight: string, from: string, to: string, date: string) {
  const pad = (s: string, n: number) => s.padEnd(n).slice(0, n);
  const [carrier, number] = [flight.slice(0, 2), flight.slice(2)];
  const leg = `${pad("PNR123", 7)}${from}${to}${pad(carrier, 3)}${number.padStart(4, "0").padEnd(5)}${String(julian(date)).padStart(3, "0")}Y012A0001 100`;
  const result = await writeBarcode(`M1${pad(name, 20)}E${leg}`, { format: "PDF417", scale: 3 });
  if (result.error || !result.image) throw new Error(`barcode: ${result.error}`);
  return Buffer.from(await result.image.arrayBuffer());
}

test("a matching boarding pass gives the trip a Pass verified badge; someone else's doesn't", async ({ rider }) => {
  const { page, errors } = await rider({ name: "Asha Rao", gender: "Woman" });
  await addTripToAirport(page, { search: "Jayanagar", suggestion: "11th Main Road" });
  await expect(page.getByText("Verify your boarding pass")).toBeVisible();
  const upload = page.locator('input[type=file][accept*="pdf"]');

  // Someone else's pass: refused, with a reason.
  await upload.setInputFiles({ name: "pass.png", mimeType: "image/png", buffer: await boardingPassImage("SHAH/BELA", "6E2131", "BLR", "DEL", tomorrow()) });
  await expect(page.getByText("The name on this boarding pass doesn't match your profile name, Asha Rao.", { exact: false })).toBeVisible();

  // Her pass for another day: refused too. Passes print only the day of the year, so a fixed date
  // would clash with the trip's date once a year (1 Jan 2026 failed on 31 Dec 2026): use ten days later.
  await upload.setInputFiles({ name: "pass.png", mimeType: "image/png", buffer: await boardingPassImage("RAO/ASHA MS", "6E2131", "BLR", "DEL", daysAfter(tomorrow(), 10)) });
  await expect(page.getByText(/This boarding pass is for a different flight, date or airport/)).toBeVisible();

  // Her own pass for this flight: verified.
  await upload.setInputFiles({ name: "pass.png", mimeType: "image/png", buffer: await boardingPassImage("RAO/ASHA MS", "6E2131", "BLR", "DEL", tomorrow()) });
  await expect(page.getByText("Boarding pass verified")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Boarding pass verified")).toBeVisible();
  expect(errors).toEqual([]);
});
