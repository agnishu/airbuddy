import { ADMIN_PHONE } from "./env";
import { addTripToAirport, admin, expect, test } from "./helpers";

const tripId = (url: string) => url.match(/\/trips\/([0-9a-f-]{36})/)![1];

test("after a confirmed ride both riders rate it, ratings show on match cards and no-shows reach the admin", async ({ rider }) => {
  test.setTimeout(180_000);
  const asha = await rider({ name: "Asha Rao", gender: "Woman" });
  const bela = await rider({ name: "Bela Shah", gender: "Woman" });
  const db = admin();

  // Bela asks Asha, Asha accepts, and they agree the ride (set straight in the database to keep this test short).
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
  const requestId = chatUrl.split("/chat/")[1];

  // Before the ride there's nothing to rate.
  await db.from("match_requests").update({ status: "confirmed" }).eq("id", requestId);
  await db.from("trips").update({ status: "matched" }).in("id", [ashaTrip, belaTrip]);
  await asha.page.goto(`/rate/${requestId}`);
  await expect(asha.page.getByText("Nothing to rate here")).toBeVisible();

  // The ride was 4 hours ago: the 5-minute job asks both riders how it went.
  const fourHoursAgo = new Date(Date.now() - 4 * 3_600_000).toISOString();
  await db.from("trips").update({ ride_time: fourHoursAgo }).in("id", [ashaTrip, belaTrip]);
  const { data: reminded, error } = await db.rpc("queue_rating_reminders");
  expect(error).toBeNull();
  expect(reminded).toBeGreaterThanOrEqual(1);
  const { data: notes } = await db.from("notifications").select("title, url").like("tag", `rate-${requestId}`);
  expect(notes?.map((n) => n.title).sort()).toEqual(["How was your ride with Asha?", "How was your ride with Bela?"]);
  expect(notes?.[0].url).toBe(`/rate/${requestId}`);

  // Asha skipped the notification: Your trips asks her instead.
  await asha.page.goto("/trips");
  const card = asha.page.getByRole("link", { name: /How was your ride with Bela\?/ });
  await expect(card).toBeVisible();
  await asha.page.screenshot({ path: "test-results/ratings/1-your-trips-card.png" });
  await card.click();
  await expect(asha.page.getByText("Did you share the ride with Bela?")).toBeVisible();
  await asha.page.screenshot({ path: "test-results/ratings/2-did-you-share.png" });
  await asha.page.getByRole("button", { name: "Yes, we shared it" }).click();
  await expect(asha.page.getByRole("button", { name: "Send" })).toBeDisabled();
  // Riders tap the big thumb and the tag chips (the inputs inside are visually hidden).
  const tap = (role: "radio" | "checkbox", name: string) =>
    asha.page.locator("label").filter({ has: asha.page.getByRole(role, { name, exact: true }) }).click();
  await tap("radio", "Good");
  await tap("checkbox", "On time");
  await tap("checkbox", "Friendly");
  await expect(asha.page.getByRole("checkbox", { name: "Friendly" })).toBeChecked();
  await asha.page.getByLabel("Anything else? (optional)").fill("Lovely ride, very punctual");
  await asha.page.screenshot({ path: "test-results/ratings/3-thumbs-and-tags.png" });
  await asha.page.getByRole("button", { name: "Send" }).click();
  await expect(asha.page.getByText(/Thanks for rating/)).toBeVisible();
  await expect(asha.page.getByRole("link", { name: /How was your ride with Bela\?/ })).toHaveCount(0);
  await asha.page.screenshot({ path: "test-results/ratings/4-thanks.png" });

  // Bela finds it in the chat, and says Asha didn't show up.
  await bela.page.goto(chatUrl);
  await bela.page.getByRole("link", { name: /How was your ride with Asha\?/ }).click();
  await bela.page.getByRole("button", { name: "Asha didn't show up" }).click();
  await bela.page.getByLabel("Anything we should know? (optional)").fill("Waited 20 minutes at the gate");
  await bela.page.screenshot({ path: "test-results/ratings/5-no-show.png" });
  await bela.page.getByRole("button", { name: "Send" }).click();
  await expect(bela.page.getByText(/We keep an eye on riders who don't show up/)).toBeVisible();

  const { data: saved } = await db.from("ride_ratings").select("rater_id, shared, thumbs_up, tags, comment").eq("request_id", requestId);
  expect(saved).toHaveLength(2);
  expect(saved!.find((r) => r.shared === "yes")).toMatchObject({ thumbs_up: true, tags: ["On time", "Friendly"], comment: "Lovely ride, very punctual" });

  // Bela has 1 shared ride (from Asha), so nothing shows yet. Two older rides make it 3.
  const belaId = saved!.find((r) => r.shared === "no_show")!.rater_id;
  const ashaId = saved!.find((r) => r.shared === "yes")!.rater_id;
  const eightDaysAgo = new Date(Date.now() - 8 * 86_400_000).toISOString();
  const { error: insertError } = await db.from("ride_ratings").insert([
    { rater_id: ashaId, rated_id: belaId, shared: "yes", thumbs_up: true, tags: ["On time"], ride_at: eightDaysAgo },
    { rater_id: ashaId, rated_id: belaId, shared: "yes", thumbs_up: false, tags: [], ride_at: eightDaysAgo },
  ]);
  expect(insertError).toBeNull();
  await bela.page.goto("/profile");
  await expect(bela.page.getByTestId("rating-line")).toHaveText("Shared 3 rides · 2 👍 · On time, Friendly");
  await bela.page.locator("#ratings").screenshot({ path: "test-results/ratings/6-profile.png" });

  // Asha's next trip: Bela's match card shows her ratings. Asha's own aren't shown (none revealed as shared).
  await addTripToAirport(bela.page, { search: "Sony World", suggestion: "Sony World Junction" });
  await addTripToAirport(asha.page, { search: "80 Feet", suggestion: "80 Feet Road" });
  const belaCard = asha.page.locator(".card", { hasText: "Bela" });
  await expect(belaCard.getByTestId("rating-line")).toHaveText("Shared 3 rides · 2 👍 · On time, Friendly");
  await belaCard.screenshot({ path: "test-results/ratings/7-match-card.png" });
  await bela.page.reload();
  await expect(bela.page.locator(".card", { hasText: "Asha" })).toBeVisible();
  await expect(bela.page.locator(".card", { hasText: "Asha" }).getByTestId("rating-line")).toHaveCount(0);

  // The admin sees the no-show and the private note.
  const nita = await rider({ name: "Nita Admin", gender: "Woman", phone: ADMIN_PHONE });
  await nita.page.goto("/admin#ratings");
  const noShows = nita.page.getByTestId("no-shows");
  await expect(noShows).toContainText("Asha Rao didn't show up for Bela");
  await expect(noShows).toContainText("Waited 20 minutes at the gate");
  await expect(nita.page.getByTestId("rating-notes")).toContainText("Lovely ride, very punctual");
  await nita.page.locator("#ratings").screenshot({ path: "test-results/ratings/8-admin.png" });

  expect(asha.errors).toEqual([]);
  expect(bela.errors).toEqual([]);
});
