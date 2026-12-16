import type { Page } from "@playwright/test";
import { addTripToAirport, chooseAddress, expect, openNewTrip, test, tickSafetyNote, tomorrow } from "./helpers";

/**
 * Current Chrome on Android returns a Promise from scrollIntoView. A chat effect written without braces
 * handed that Promise to React as a clean-up function and crashed the chat after the first new message
 * (fixed in PR #20). Every browser here behaves like that new Chrome, so the crash can't come back unnoticed.
 */
async function behaveLikeNewChrome(page: Page) {
  await page.context().addInitScript(() => {
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (...args: Parameters<typeof original>) {
      original.apply(this, args);
      return Promise.resolve() as unknown as void;
    };
  });
}

test("two riders match, agree a plan in chat, book the cab and see the donation card", async ({ rider }) => {
  test.setTimeout(150_000);
  const asha = await rider({ name: "Asha Rao", gender: "Woman" });
  const bela = await rider({ name: "Bela Shah", gender: "Woman" });
  await behaveLikeNewChrome(asha.page);
  await behaveLikeNewChrome(bela.page);

  // Both fly 6E 2131 tomorrow from addresses about 300 m apart.
  await addTripToAirport(asha.page, { search: "80 Feet", suggestion: "80 Feet Road" });
  await addTripToAirport(bela.page, { search: "Sony World", suggestion: "Sony World Junction" });

  // Bela sees Asha as a match, with what other riders are allowed to see.
  await expect(bela.page.getByRole("heading", { name: "1 match" })).toBeVisible();
  const card = bela.page.locator(".card", { hasText: "Asha" });
  await expect(card.getByText("Koramangala · under 1 km")).toBeVisible();
  await expect(card.getByText("leaves at the same time")).toBeVisible();
  await expect(card.getByRole("img", { name: "Travelling alone · 1 check-in bag" })).toBeVisible();
  // Asha hasn't scanned her boarding pass, and the card says so.
  await expect(card.getByText("Pass not verified")).toBeVisible();
  await expect(bela.page.getByText("Rao")).toHaveCount(0); // first name only, never the surname
  // The button answers the tap at once ("Sending…"), even on a slow network, while the request is saved.
  await bela.page.route("**/trips/*", async (route) => {
    if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await card.getByRole("button", { name: "Ask to share" }).click();
  await expect(card.getByRole("button", { name: "Sending…" })).toBeDisabled();
  await expect(bela.page.getByText(/Request sent\. Asha has until/)).toBeVisible();
  await bela.page.unroute("**/trips/*");

  // Asha's trip list shows the request; she accepts and the chat opens.
  await asha.page.goto("/trips");
  await expect(asha.page.getByText("Someone wants to share")).toBeVisible();
  await asha.page.getByText("Someone wants to share").click();
  await expect(asha.page.getByRole("heading", { name: "Someone wants to share with you" })).toBeVisible();
  await asha.page.getByRole("button", { name: "Accept and chat" }).click();
  await expect(asha.page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  const chatUrl = asha.page.url();

  // Chat: quick reply and a typed message both appear, and the page doesn't crash.
  await asha.page.getByRole("button", { name: "Hi! Happy to share." }).click();
  await expect(asha.page.locator("p", { hasText: "Hi! Happy to share." })).toBeVisible();
  await asha.page.getByLabel("Message Bela").fill("I'm near Sony World, see you at 7:30?");
  await asha.page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(asha.page.getByText("I'm near Sony World, see you at 7:30?")).toBeVisible();
  await expect(asha.page.getByLabel("Message Bela")).toBeVisible();
  // A message shows straight away. If it can't be saved it stays, marked "Not sent", and a tap sends it again.
  await asha.page.route("**/rest/v1/messages*", (route) =>
    route.request().method() === "POST" ? route.fulfill({ status: 503, body: "{}" }) : route.continue(),
  );
  await asha.page.getByLabel("Message Bela").fill("Signal is weak here");
  await asha.page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(asha.page.locator("p", { hasText: "Signal is weak here" })).toBeVisible();
  await expect(asha.page.getByLabel("Message Bela")).toHaveValue("");
  const retry = asha.page.getByRole("button", { name: "Not sent. Tap to try again" });
  await expect(retry).toBeVisible();
  await asha.page.unroute("**/rest/v1/messages*");
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(asha.page.locator("p", { hasText: "Signal is weak here" })).toHaveCount(1);
  // The chat says Bela's pass isn't verified, and her photo opens full screen.
  await expect(asha.page.getByText("Pass not verified")).toBeVisible();
  await asha.page.getByRole("button", { name: "See Bela's photo bigger" }).click();
  const bigPhoto = asha.page.getByRole("dialog", { name: "Bela's photo" });
  await expect(bigPhoto.getByRole("img", { name: "Photo of Bela" })).toBeVisible();
  await bigPhoto.getByRole("button", { name: "Close" }).click();
  await expect(bigPhoto).toHaveCount(0);
  expect(asha.errors).toEqual([]);

  // Bela sees the messages and proposes a plan.
  await bela.page.goto(chatUrl);
  await expect(bela.page.getByText("I'm near Sony World, see you at 7:30?")).toBeVisible();
  // Message times are in the rider's own time zone (India here), not the server's UTC.
  const sentAt = bela.page.locator("p", { hasText: "see you at 7:30?" }).locator("+ span time");
  const iso = await sentAt.getAttribute("datetime");
  const local = await bela.page.evaluate((i) => new Date(i!).toLocaleString(undefined, { hour: "numeric", minute: "2-digit" }), iso);
  // Shown as "11:52 AM", like the big trip times.
  await expect(sentAt).toHaveText(local.replace(/\b(am|pm)\b/g, (m) => m.toUpperCase()));
  await bela.page.getByRole("button", { name: "Propose a ride plan" }).click();
  await bela.page.getByLabel("Pickup point").fill("Sony World signal, near the bus stop");
  await bela.page.getByLabel("Who books the cab?").selectOption({ label: "Asha" });
  await bela.page.getByRole("button", { name: "Send plan" }).click();
  await expect(bela.page.getByText("Waiting for Asha to accept")).toBeVisible();

  // Asha accepts: the ride is confirmed for both.
  await asha.page.reload();
  await asha.page.getByRole("button", { name: "Accept plan" }).click();
  await expect(asha.page.getByText("Ride confirmed", { exact: true })).toBeVisible();
  await expect(asha.page.getByText(/Pickup at Sony World signal, near the bus stop/)).toBeVisible();
  // The safety reminder is pinned above the booking.
  await expect(asha.page.getByRole("heading", { name: "Stay safe with Bela" })).toBeVisible();
  await expect(asha.page.getByText("When you meet, check Bela looks like their photo before you get in.")).toBeVisible();

  // Asha books: the Uber link is ready, then she shares the driver.
  await asha.page.getByRole("button", { name: "I'll book it" }).click();
  await expect(asha.page.getByText("You're booking the cab")).toBeVisible();
  await expect(asha.page.getByRole("link", { name: "Book on Uber" })).toHaveAttribute("href", /^https:\/\/m\.uber\.com\/ul\/\?/);
  // Before booking, Asha is reminded to add Bela's pickup as a stop in Uber.
  await expect(asha.page.getByText("Before you book: add Bela's pickup as a stop")).toBeVisible();
  await expect(asha.page.getByText(/Ask Bela to tap "Send my location"/)).toBeVisible();

  // Bela sends her exact pickup spot from the booking card; it lands in the chat as a map pin.
  await bela.page.context().grantPermissions(["geolocation"]);
  await bela.page.context().setGeolocation({ latitude: 12.9372, longitude: 77.6268, accuracy: 20 });
  await bela.page.reload();
  await expect(bela.page.getByText("Asha is booking the cab")).toBeVisible();
  await bela.page.getByRole("button", { name: "Send where I am now" }).click();
  await expect(bela.page.getByText("You shared your location")).toBeVisible();
  await expect(bela.page.getByText("You've sent a location in the chat.")).toBeVisible();

  // Asha's reminder now shows Bela's pin, ready to copy into Uber or open in Maps.
  await asha.page.reload();
  const reminder = asha.page.locator("div.border-amber-300", { hasText: "Before you book" });
  await expect(reminder.getByText("Bela's pickup", { exact: true })).toBeVisible();
  await expect(reminder.getByText("Sony World Junction, Koramangala, Bengaluru")).toBeVisible();
  await expect(reminder.getByRole("link", { name: "Open in Maps" })).toHaveAttribute("href", "https://maps.google.com/?q=12.93720,77.62680");
  await expect(asha.page.getByText("Bela's location")).toBeVisible();

  await asha.page.getByLabel("Driver, car and number plate").fill("Ravi, white Dzire, KA 01 AB 1234");
  await asha.page.getByRole("button", { name: "Share with Bela" }).click();
  await expect(asha.page.getByText("You booked the cab")).toBeVisible();

  // Once booked, the optional donation card shows the UPI ID.
  await expect(asha.page.getByText("Airbuddy is free. Like it? Chip in to keep it running.")).toBeVisible();
  await expect(asha.page.getByRole("button", { name: "airbuddy-test@upi" })).toBeVisible();
  await expect(asha.page.getByRole("link", { name: "₹50" })).toHaveAttribute("href", /^upi:\/\/pay\?pa=airbuddy-test%40upi/);

  // Bela sees the booking and the driver.
  await bela.page.reload();
  await expect(bela.page.getByText("Asha booked the cab")).toBeVisible();
  await expect(bela.page.getByText("Driver: Ravi, white Dzire, KA 01 AB 1234")).toBeVisible();

  // Safety menu is one tap away in a confirmed ride, and the reminder notification's link opens it.
  await bela.page.getByRole("button", { name: "Safety" }).click();
  await expect(bela.page.getByRole("dialog").getByRole("button", { name: "Share my location" })).toBeVisible();
  await bela.page.goto(`${chatUrl}?safety=1`);
  await expect(bela.page.getByRole("dialog").getByRole("link", { name: "Call 112" })).toBeVisible();

  // Both trips now show as confirmed.
  await bela.page.goto("/trips");
  await expect(bela.page.getByText("Ride confirmed")).toBeVisible();
  expect(asha.errors).toEqual([]);
  expect(bela.errors).toEqual([]);
});

test("a declined request tells the asker, and riders far apart don't match", async ({ rider }) => {
  const chetan = await rider({ name: "Chetan Kumar" });
  const dinesh = await rider({ name: "Dinesh Reddy" });
  const farAway = await rider({ name: "Gautam Bose" });
  await addTripToAirport(chetan.page, { search: "80 Feet", suggestion: "80 Feet Road" });
  await addTripToAirport(farAway.page, { search: "Whitefield", suggestion: "ITPL Main Road" });
  await addTripToAirport(dinesh.page, { search: "Sony World", suggestion: "Sony World Junction" });

  await expect(dinesh.page.getByRole("heading", { name: "1 match" })).toBeVisible();
  await expect(dinesh.page.getByText("Gautam")).toHaveCount(0); // Whitefield is about 12 km away
  await dinesh.page.locator(".card", { hasText: "Chetan" }).getByRole("button", { name: "Ask to share" }).click();
  // Wait until the request is saved; reloading Chetan's page sooner can show it without the request.
  await expect(dinesh.page.getByText(/Request sent\. Chetan has until/)).toBeVisible();

  await chetan.page.reload();
  await chetan.page.getByRole("button", { name: "Decline" }).click();
  await dinesh.page.reload();
  await expect(dinesh.page.getByText("Chetan isn't available for this ride.")).toBeVisible();
});

test("same-gender matching is on by default for women and hides riders of another gender", async ({ rider }) => {
  const hema = await rider({ name: "Hema Nair", gender: "Woman" });
  const irfan = await rider({ name: "Irfan Ali", gender: "Man" });
  await openNewTrip(hema.page);
  await expect(hema.page.getByLabel(/Only match me with riders of my gender/)).toBeChecked();
  await addTripToAirport(hema.page, { search: "80 Feet", suggestion: "80 Feet Road" });
  await addTripToAirport(irfan.page, { search: "Sony World", suggestion: "Sony World Junction" });
  await expect(irfan.page.getByRole("heading", { name: "No matches yet" })).toBeVisible();
  await hema.page.reload();
  await expect(hema.page.getByRole("heading", { name: "No matches yet" })).toBeVisible();
});

test("a rider who asks for verified riders only sees riders whose boarding pass is verified", async ({ rider }) => {
  const asha = await rider({ name: "Asha Rao", gender: "Woman" });
  const bela = await rider({ name: "Bela Shah", gender: "Woman" });
  await addTripToAirport(bela.page, { search: "Sony World", suggestion: "Sony World Junction" });

  // Asha's form says gender is only checked for ID-verified riders, and offers the verified-only filter.
  await openNewTrip(asha.page);
  await expect(asha.page.getByText(/Gender is checked only for riders with the ID verified badge, so also look at their photo and\s+badges/)).toBeVisible();
  await asha.page.getByLabel("Departure date").fill(tomorrow());
  await asha.page.getByLabel("Flight number").fill("6E 2131");
  await expect(asha.page.getByRole("group", { name: "Your flight" }).getByText("Departs")).toBeVisible();
  await chooseAddress(asha.page, "80 Feet", "80 Feet Road");
  await asha.page.getByLabel(/Only verified riders/).check();
  await asha.page.getByRole("button", { name: "Find ride buddies" }).click();
  await tickSafetyNote(asha.page);
  await expect(asha.page).toHaveURL(/\/trips\/[0-9a-f-]{36}$/);

  // Bela hasn't verified her pass, so Asha doesn't see her, though Bela still sees Asha.
  await expect(asha.page.getByRole("heading", { name: "No matches yet" })).toBeVisible();
  // She still sees Bela at the end, as a ride outside her filters.
  await expect(asha.page.getByText(/aren.t based on your filters \(verified riders only\)/)).toBeVisible();
  await expect(asha.page.locator(".card", { hasText: "Bela" }).getByText("Not in your filters")).toBeVisible();
  await bela.page.reload();
  await expect(bela.page.getByRole("heading", { name: "1 match" })).toBeVisible();
  expect(asha.errors).toEqual([]);
});
