import { addTripToAirport, admin, expect, test } from "./helpers";

/** Runs one flight re-check the way the 15-minute job does, without calling the flight service. */
async function flightCheck(tripId: string, stage: number, status: "ok" | "cancelled", minutesLater = 0) {
  const db = admin();
  const { data: trip } = await db.from("trips").select("flight_time").eq("id", tripId).single();
  const flightTime = status === "ok" ? new Date(Date.parse(trip!.flight_time) + minutesLater * 60_000).toISOString() : null;
  const { data, error } = await db.rpc("apply_flight_check", { p_trip: tripId, p_stage: stage, p_status: status, p_flight_time: flightTime });
  expect(error).toBeNull();
  return data;
}

const tripId = (url: string) => url.match(/\/trips\/([0-9a-f-]{36})/)![1];

test("a delayed flight shows on both riders' screens, and a cancelled one closes the chat until reinstated", async ({ rider }) => {
  test.setTimeout(150_000);
  const asha = await rider({ name: "Asha Rao", gender: "Woman" });
  const bela = await rider({ name: "Bela Shah", gender: "Woman" });

  await addTripToAirport(asha.page, { search: "80 Feet", suggestion: "80 Feet Road" });
  const ashaTrip = tripId(asha.page.url());
  await addTripToAirport(bela.page, { search: "Sony World", suggestion: "Sony World Junction" });
  const belaTrip = tripId(bela.page.url());
  await bela.page.locator(".card", { hasText: "Asha" }).getByRole("button", { name: "Ask to share" }).click();
  await expect(bela.page.getByText(/Request sent/)).toBeVisible();
  await asha.page.goto(`/trips/${ashaTrip}`);
  await asha.page.getByRole("button", { name: "Accept and chat" }).click();
  await expect(asha.page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  const chatUrl = asha.page.url();

  // Asha's flight is delayed 50 minutes: she's offered a later leave time, nothing moves by itself.
  expect(await flightCheck(ashaTrip, 1, "ok", 50)).toBe("suggested");
  await asha.page.goto("/trips");
  await expect(asha.page.getByText("Delayed 50 min")).toBeVisible();
  await expect(asha.page.getByText("New leave time suggested")).toBeVisible();
  await asha.page.screenshot({ path: "test-results/flight-changes/1-trips-delayed.png" });
  await asha.page.getByText("New leave time suggested").click();
  await expect(asha.page.getByText(/Your flight now departs at/)).toBeVisible();
  await expect(asha.page.getByText(/Was due to depart at/)).toBeVisible();
  await asha.page.screenshot({ path: "test-results/flight-changes/2-new-leave-time.png", fullPage: true });

  // Bela sees Asha's delay on her trip and in the chat.
  await bela.page.goto(`/trips/${belaTrip}`);
  const note = bela.page.locator("div.rounded-xl", { hasText: "Asha's flight 6E2131" });
  await expect(note.getByText("Delayed 50 min")).toBeVisible();
  await bela.page.screenshot({ path: "test-results/flight-changes/3-buddy-trip-note.png", fullPage: true });
  await bela.page.goto(chatUrl);
  await expect(bela.page.getByText("Asha's flight 6E2131")).toBeVisible();
  await bela.page.screenshot({ path: "test-results/flight-changes/4-buddy-chat-note.png" });

  // Asha takes the new time.
  await asha.page.getByRole("button", { name: "Use new time" }).click();
  await expect(asha.page.getByText(/Your flight now departs at/)).toHaveCount(0);

  // Then the flight is cancelled: the chat closes for both, and Bela can bring it back.
  expect(await flightCheck(ashaTrip, 2, "cancelled")).toBe("cancelled");
  await asha.page.goto(`/trips/${ashaTrip}`);
  await expect(asha.page.getByText("Your flight looks cancelled").first()).toBeVisible();
  await expect(asha.page.getByRole("button", { name: "Reinstate chat" })).toBeVisible();
  await asha.page.screenshot({ path: "test-results/flight-changes/5-own-flight-cancelled.png", fullPage: true });
  await bela.page.goto(chatUrl);
  await expect(bela.page.getByText("Asha's flight looks cancelled")).toBeVisible();
  await bela.page.screenshot({ path: "test-results/flight-changes/6-buddy-chat-reinstate.png" });
  await bela.page.getByRole("button", { name: "Reinstate chat" }).click();
  await expect(bela.page.getByLabel("Message Asha")).toBeVisible();

  expect(asha.errors).toEqual([]);
  expect(bela.errors).toEqual([]);
});
