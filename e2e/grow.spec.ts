import { addTripToAirport, expect, newPhoneSession, ready, test, tomorrow } from "./helpers";

test("when nobody matches, the closest rider is shown and can be asked anyway", async ({ rider }) => {
  test.setTimeout(120_000);
  const dinesh = await rider({ name: "Dinesh Rao" });
  const gautam = await rider({ name: "Gautam Shah" });
  await addTripToAirport(dinesh.page, { search: "80 Feet", suggestion: "80 Feet Road" });
  // Whitefield is about 13 km from Koramangala: too far for a match, close enough to list.
  await addTripToAirport(gautam.page, { search: "Whitefield", suggestion: "ITPL Main Road" });
  await expect(gautam.page.getByRole("heading", { name: "No matches yet" })).toBeVisible();

  const closest = gautam.page.getByTestId("closest-rides");
  await expect(closest.getByRole("heading", { name: "Closest rider" })).toBeVisible();
  const card = closest.locator(".card", { hasText: "Dinesh" });
  await expect(card.getByText(/Koramangala · about 1\d km/)).toBeVisible();
  await expect(card.getByText("leaves at the same time")).toBeVisible();

  // Asking says it's a bit out of the way first; Back leaves it unsent.
  await card.getByRole("button", { name: "Ask anyway" }).click();
  const confirm = card.getByRole("alertdialog", { name: "A bit out of your way" });
  await expect(confirm.getByText(/Dinesh is about 1\d km from you/)).toBeVisible();
  await confirm.getByRole("button", { name: "Back" }).click();
  await expect(confirm).toHaveCount(0);
  await card.getByRole("button", { name: "Ask anyway" }).click();
  await confirm.getByRole("button", { name: "Proceed" }).click();
  await expect(gautam.page.getByText(/Request sent\. Dinesh has until/)).toBeVisible();

  // Dinesh sees who asked him, with the distance, and can accept.
  await dinesh.page.reload();
  await expect(dinesh.page.getByRole("heading", { name: "Someone wants to share with you" })).toBeVisible();
  const request = dinesh.page.locator(".card", { hasText: "Gautam" });
  await expect(request.getByText(/Whitefield · about 1\d km/)).toBeVisible();
  await request.getByRole("button", { name: "Accept and chat" }).click();
  await expect(dinesh.page).toHaveURL(/\/chat\//);
  expect(dinesh.errors).toEqual([]);
  expect(gautam.errors).toEqual([]);
});

test("a rider invites a buddy with a link that opens Add a trip filled in", async ({ rider, browser }) => {
  test.setTimeout(120_000);
  const asha = await rider({ name: "Asha Menon", gender: "Woman" });
  await addTripToAirport(asha.page, { search: "80 Feet", suggestion: "80 Feet Road" });
  const tripId = asha.page.url().split("/").pop()!;

  // The trip page offers WhatsApp, with the day, time, area and link in the message.
  const invite = asha.page.getByRole("region", { name: "Invite a ride buddy" });
  const whatsapp = invite.getByRole("link", { name: "WhatsApp" });
  await expect(whatsapp).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);
  const text = decodeURIComponent((await whatsapp.getAttribute("href"))!.split("text=")[1]);
  expect(text).toMatch(/^I'm going to BLR airport on \w{3} \d+ \w{3}, leaving Koramangala around \d+:\d\d [AP]M\./);
  expect(text).toContain(`/invite/${tripId}`);

  // Anyone can open the link, signed in or not. It shows only first name, airport, time and area.
  const visitor = await newPhoneSession(browser);
  await visitor.page.goto(`/invite/${tripId}`);
  await expect(visitor.page.getByRole("heading", { name: "Asha is going to Bengaluru airport" })).toBeVisible();
  await expect(visitor.page.getByText("Leaving Koramangala")).toBeVisible();
  await expect(visitor.page.getByText("Menon")).toHaveCount(0);
  // "Add my trip" signs the visitor in first and keeps the filled-in details for afterwards.
  await visitor.page.getByRole("link", { name: "Add my trip" }).click();
  await expect(visitor.page).toHaveURL(/\/login\?next=/);
  expect(decodeURIComponent(new URL(visitor.page.url()).searchParams.get("next")!)).toBe(
    `/trips/new?dir=to_airport&airport=BLR&date=${tomorrow()}&invite=${tripId}`,
  );
  await visitor.context.close();

  // A signed-in rider lands on Add a trip with the day and airport already picked: only the time is left.
  const bela = await rider({ name: "Bela Shah", gender: "Woman" });
  await bela.page.goto(`/invite/${tripId}`);
  await bela.page.getByRole("link", { name: "Add my trip" }).click();
  await expect(bela.page.getByTestId("invite-note")).toHaveText(/Asha invited you to share a cab to Bengaluru airport/);
  const finder = bela.page.getByRole("region", { name: "Find my flight" });
  const choices = finder.getByRole("group", { name: "Your choices" });
  await expect(choices.getByRole("button", { name: "Day: Tomorrow. Change" })).toBeVisible();
  await expect(choices.getByRole("button", { name: /Bengaluru\. Change/ })).toBeVisible();
  await expect(finder.getByRole("button", { name: "Morning, 6 AM–12" })).toBeVisible();

  // Once the trip is cancelled the link says so.
  await asha.page.getByRole("button", { name: "Cancel this trip" }).click();
  await asha.page.getByRole("button", { name: "Cancel trip" }).click();
  await expect(asha.page).toHaveURL(/\/trips$/);
  await bela.page.goto(`/invite/${tripId}`);
  await expect(bela.page.getByRole("heading", { name: "This trip isn't open any more" })).toBeVisible();
  expect(asha.errors).toEqual([]);
  expect(bela.errors).toEqual([]);
});

test("a visitor starts with their trip on the home page before signing in", async ({ browser }) => {
  const { page, errors, context } = await newPhoneSession(browser);
  await page.goto("/");
  await ready(page, "#home-airport");
  const start = page.getByRole("region", { name: "Start with your trip" });
  await start.getByRole("button", { name: "From the airport" }).click();
  await start.getByLabel("Which airport?").fill("Port Blair");
  await start.getByRole("button", { name: /IXZ/ }).click();
  await expect(start.getByTestId("home-rider-count")).toHaveText(/(No one is looking for a ride from IXZ yet|looking for a ride buddy from IXZ)/);
  await start.getByRole("button", { name: "Tomorrow" }).click();
  await start.getByRole("link", { name: "Find a ride buddy" }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(decodeURIComponent(new URL(page.url()).searchParams.get("next")!)).toBe(`/trips/new?dir=from_airport&airport=IXZ&date=${tomorrow()}`);
  expect(errors).toEqual([]);
  await context.close();
});
