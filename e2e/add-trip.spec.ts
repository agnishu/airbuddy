import { HEBBAL_GPS } from "./fixtures";
import { chooseAddress, expect, openFinder, openNewTrip, test, tickSafetyNote, tomorrow } from "./helpers";

test.describe("Adding a trip", () => {
  test("by flight number: times are filled in and the trip is saved", async ({ rider }) => {
    const { page, errors } = await rider({ name: "Rahul Verma" });
    await openNewTrip(page);
    await page.getByLabel("Departure date").fill(tomorrow());
    await page.getByLabel("Flight number").fill("6E 2131");
    // Looked up by itself after a pause in typing.
    await expect(page.getByText("IndiGo 6E2131: BLR → DEL")).toBeVisible();
    // The departure time is shown big, with the day spelled out.
    const flightCard = page.getByRole("group", { name: "Your flight" });
    await expect(flightCard.getByText("10:00", { exact: true })).toBeVisible();
    await expect(flightCard.getByText("Tomorrow")).toBeVisible();
    await expect(flightCard.getByText(/Terminal 1/)).toBeVisible();
    // One flight: shown as found, and the rider is taken straight to the address.
    const card = page.getByRole("group", { name: "Your flight" });
    await expect(card.getByText("Flight found")).toBeVisible();
    await expect(page.getByLabel("Pickup address")).toBeFocused();
    // Tapping the card also moves on.
    await card.getByText("IndiGo 6E2131: BLR → DEL").click();
    await expect(page.getByLabel("Pickup address")).toBeFocused();
    // "Change" starts over: an empty flight number and Find my flight, the date kept.
    await card.getByRole("button", { name: "Change" }).click();
    await expect(card).toHaveCount(0);
    await expect(page.getByLabel("Flight number")).toHaveValue("");
    await expect(page.getByLabel("Flight number")).toBeFocused();
    await expect(page.getByRole("button", { name: /Don.t know your flight number/ })).toBeVisible();
    await expect(page.getByLabel("Departure date")).toHaveValue(tomorrow());
    await page.getByLabel("Flight number").fill("6E 2131");
    await expect(card.getByText("IndiGo 6E2131: BLR → DEL")).toBeVisible();
    await card.click();
    await expect(page.getByLabel("Pickup address")).toBeFocused();
    // 10:00 departure → leave home 2.5 hours earlier, shown big and easy to nudge.
    await expect(page.getByLabel("Leave home at")).toHaveValue(`${tomorrow()}T07:30`);
    const leave = page.locator("#leave-card");
    await expect(leave.getByText("7:30", { exact: true })).toBeVisible();
    await expect(leave.getByText("2 h 30 min before your flight (our suggestion).")).toBeVisible();
    await leave.getByRole("button", { name: "15 minutes earlier" }).click();
    await expect(page.getByLabel("Leave home at")).toHaveValue(`${tomorrow()}T07:15`);
    await expect(leave.getByText("7:15", { exact: true })).toBeVisible();
    await expect(leave.getByText("2 h 45 min before your flight.")).toBeVisible();
    await leave.getByRole("button", { name: "15 minutes later" }).click();
    await leave.getByRole("button", { name: "15 minutes later" }).click();
    await expect(page.getByLabel("Leave home at")).toHaveValue(`${tomorrow()}T07:45`);

    await chooseAddress(page, "Indiranagar", "100 Feet Road");
    // Area chips from the address; the rider can pick the one others will see.
    await page.getByRole("button", { name: "HAL 2nd Stage" }).click();
    await expect(page.getByLabel("Area shown to other riders")).toHaveValue("HAL 2nd Stage");
    await page.getByRole("button", { name: "2", exact: true }).first().click(); // two people travelling

    await page.getByRole("button", { name: "Find ride buddies" }).click();
    // The safety note comes first, every time; "Go back" keeps the form as it was.
    const note = page.getByRole("dialog", { name: "Before you share a ride" });
    await expect(note.getByText(/can.t guarantee who someone is/)).toBeVisible();
    await note.getByRole("button", { name: "Go back" }).click();
    await expect(note).toHaveCount(0);
    await expect(page.getByLabel("Area shown to other riders")).toHaveValue("HAL 2nd Stage");
    await page.getByRole("button", { name: "Find ride buddies" }).click();
    await tickSafetyNote(page);
    await expect(page).toHaveURL(/\/trips\/[0-9a-f-]{36}$/);
    await expect(page.getByText("6E2131 · BLR Terminal 1")).toBeVisible();
    // The leave time the rider picked is the big time on the trip page.
    await expect(page.getByText(/^Leaving /)).toBeVisible();
    await expect(page.getByText("7:45", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "No matches yet" })).toBeVisible();

    // Both the header arrow and the link at the end of the page lead back to Your trips.
    const back = page.getByRole("link", { name: "Back", exact: true });
    await expect(back).toHaveAttribute("href", "/trips");
    // The header Back button has the word "Back" and is big enough to tap easily.
    await expect(back).toHaveText("Back");
    const box = await back.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(64);
    // It shows on Your trips with its status.
    await page.getByRole("link", { name: "Back to your trips" }).click();
    await expect(page).toHaveURL(/\/trips$/);
    await expect(page.getByText("Searching")).toBeVisible();
    await expect(page.getByRole("link", { name: /HAL 2nd Stage → BLR/ }).getByText("7:45", { exact: true })).toBeVisible();
    // Opening the trip and tapping Back steps back to the list already loaded, which is still up to date.
    await page.getByRole("link", { name: /HAL 2nd Stage → BLR/ }).click();
    await expect(page).toHaveURL(/\/trips\/[^/]+$/);
    await page.getByRole("link", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL(/\/trips$/);
    await expect(page.getByText("Searching")).toBeVisible();
    // It stepped back in history (so Forward returns to the trip) rather than adding a new page on top.
    await page.goForward();
    await expect(page).toHaveURL(/\/trips\/[^/]+$/);
    expect(errors).toEqual([]);
  });

  test("a flight number with two routes asks which one the rider is on", async ({ rider }) => {
    const { page } = await rider({ name: "Vikram Rao" });
    await openNewTrip(page);
    await page.getByLabel("Departure date").fill(tomorrow());
    await page.getByLabel("Flight number").fill("AI 101");
    await expect(page.getByText("This flight number flies more than one route that day")).toBeVisible();
    await chooseAddress(page, "Whitefield", "ITPL Main Road");
    await page.getByRole("button", { name: "Find ride buddies" }).click();
    await expect(page.getByText("Choose which route of the flight you're on.")).toBeVisible();

    // The list folds away once a route is picked, so it is tapped rather than "checked".
    await page.getByLabel(/Bengaluru \(BLR\) → Delhi \(DEL\)/).click();
    await expect(page.getByLabel("Leave home at")).toHaveValue(`${tomorrow()}T03:30`);
    // The list folds into the chosen route; "Change route" opens it again.
    const card = page.getByRole("group", { name: "Your flight" });
    await expect(card.getByText("Your route")).toBeVisible();
    await expect(page.getByText("This flight number flies more than one route that day")).toHaveCount(0);
    await card.getByRole("button", { name: "Change route" }).click();
    await page.getByLabel(/Bengaluru \(BLR\) → Delhi \(DEL\)/).click();
    await expect(card.getByText("Your route")).toBeVisible();
    await expect(page.getByLabel("Leave home at")).toHaveValue(`${tomorrow()}T03:30`);
    await page.getByRole("button", { name: "Find ride buddies" }).click();
    await tickSafetyNote(page);
    await expect(page.getByText("AI101 · BLR Terminal 2")).toBeVisible();
  });

  test("an unknown flight can be entered by hand with the airport search", async ({ rider }) => {
    const { page } = await rider({ name: "Sana Mirza", gender: "Woman" });
    await openNewTrip(page);
    await page.getByLabel("Departure date").fill(tomorrow());
    await page.getByLabel("Flight number").fill("QP 1234");
    await expect(page.getByText("No flight found with that number on that date.")).toBeVisible();
    await page.getByRole("button", { name: "Enter details by hand" }).click();

    await page.getByLabel("Departure airport").fill("Bengaluru");
    await page.getByRole("button", { name: /BLR/ }).first().click();
    await expect(page.getByText(/\(BLR\)/)).toBeVisible();
    await page.getByLabel("Departure time").fill(`${tomorrow()}T14:00`);
    await expect(page.getByLabel("Leave home at")).toHaveValue(`${tomorrow()}T11:30`);
    await chooseAddress(page, "Malleshwaram", "Sampige Road");
    await page.getByRole("button", { name: "Find ride buddies" }).click();
    await tickSafetyNote(page);
    await expect(page.getByText("QP1234 · BLR")).toBeVisible();
    await expect(page.getByText(/You typed this flight in/)).toBeVisible();
  });

  test("when the flight service is busy, the rider is told and can type the details", async ({ rider }) => {
    const { page } = await rider({ name: "Dev Patel" });
    await openNewTrip(page);
    await page.getByLabel("Departure date").fill(tomorrow());
    await page.getByLabel("Flight number").fill("6E 999");
    await expect(page.getByText("Flight lookup is busy right now. Enter the details by hand.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Enter details by hand" })).toBeVisible();
  });

  test("current location fills in the address and area", async ({ rider }) => {
    const { page } = await rider({ name: "Nikhil Jain" });
    await page.context().grantPermissions(["geolocation"]);
    await page.context().setGeolocation({ ...HEBBAL_GPS, accuracy: 20 });
    await openNewTrip(page);
    await page.getByLabel("Departure date").fill(tomorrow());
    await page.getByLabel("Flight number").fill("6E 2131");
    await expect(page.getByText("IndiGo 6E2131: BLR → DEL")).toBeVisible();
    await page.getByRole("button", { name: /current location/i }).click();
    await expect(page.getByText("Near Bellary Road, Hebbal, Bengaluru")).toBeVisible();
    await expect(page.getByLabel("Area shown to other riders")).toHaveValue("Hebbal");
    await page.getByRole("button", { name: "Find ride buddies" }).click();
    await tickSafetyNote(page);
    await expect(page).toHaveURL(/\/trips\/[0-9a-f-]{36}$/);
    await expect(page.getByText("Leaving Hebbal")).toBeVisible();
  });

  test("a trip from the airport uses the landing time", async ({ rider }) => {
    const { page } = await rider({ name: "Omar Sheikh" });
    await openNewTrip(page);
    await page.getByRole("button", { name: "From the airport" }).click();
    await page.getByLabel("Departure date of flight").fill(tomorrow());
    await page.getByLabel("Flight number").fill("6E 5310");
    await expect(page.getByRole("group", { name: "Your flight" }).getByText("Lands")).toBeVisible();
    await expect(page.getByText("We'll match you for about 45 minutes after landing")).toBeVisible();
    await chooseAddress(page, "Jayanagar", "11th Main Road");
    await expect(page.getByLabel("Leave home at")).toHaveCount(0);
    await page.getByRole("button", { name: "Find ride buddies" }).click();
    await tickSafetyNote(page);
    await expect(page.getByText("Pickup at the airport")).toBeVisible();
  });

  test("a late booking is told at once when the suggested leave time has already passed", async ({ rider }) => {
    const { page, errors } = await rider({ name: "Late Larry" });
    await openNewTrip(page);
    // The phone's clock says 8:00 AM on the day of a 10:00 flight: the 7:30 suggestion is already over.
    await page.clock.setFixedTime(new Date(`${tomorrow()}T08:00:00+05:30`));
    await page.getByLabel("Departure date").fill(tomorrow());
    await page.getByLabel("Flight number").fill("6E 2131");
    await expect(page.getByRole("group", { name: "Your flight" }).getByText("Flight found")).toBeVisible();
    await expect(page.getByLabel("Leave home at")).toHaveValue(`${tomorrow()}T07:30`);
    const leave = page.locator("#leave-card");
    // Said right away on the card, before Save.
    await expect(leave.getByRole("alert")).toContainText("This time has already passed.");
    await expect(leave.getByRole("button", { name: "15 minutes earlier" })).toBeDisabled();
    await leave.getByRole("button", { name: "Leave now" }).click();
    await expect(page.getByLabel("Leave home at")).toHaveValue(`${tomorrow()}T08:00`);
    await expect(leave.getByRole("alert")).toHaveCount(0);
    await expect(leave.getByText("2 h before your flight.")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("the rider is told what's missing instead of saving a half-filled trip", async ({ rider }) => {
    const { page } = await rider({ name: "Tara Menon", gender: "Woman" });
    await openNewTrip(page);
    await page.getByLabel("Departure date").fill(tomorrow());
    await page.getByLabel("Flight number").fill("6E 2131");
    await expect(page.getByText("IndiGo 6E2131: BLR → DEL")).toBeVisible();
    await page.getByRole("button", { name: "Find ride buddies" }).click();
    await expect(page.getByText("Choose your address.")).toBeVisible();
    await expect(page).toHaveURL(/\/trips\/new$/);
  });
});


test.describe("Riders at the airport", () => {
  /** Opens the hand-typed flight form and picks Port Blair (IXZ), an airport no other test uses. */
  async function pickPortBlair(page: import("@playwright/test").Page) {
    await openNewTrip(page);
    await page.getByLabel("Departure date").fill(tomorrow());
    await page.getByLabel("Flight number").fill("QP 1234");
    await page.getByRole("button", { name: "Enter details by hand" }).click();
    await page.getByLabel("Departure airport").fill("Port Blair");
    await page.getByRole("button", { name: /IXZ/ }).first().click();
  }

  test("once the airport is known, riders see how many others are looking there", async ({ rider }) => {
    const first = await rider({ name: "Meera Nair", gender: "Woman" });
    await pickPortBlair(first.page);
    const count = first.page.getByTestId("airport-rider-count");
    await expect(count).toHaveText("No one is looking for a ride to IXZ yet. Be the first!");
    await first.page.getByLabel("Departure time").fill(`${tomorrow()}T14:00`);
    await chooseAddress(first.page, "Malleshwaram", "Sampige Road");
    await first.page.getByRole("button", { name: "Find ride buddies" }).click();
    await tickSafetyNote(first.page);
    await expect(first.page.getByText("QP1234 · IXZ")).toBeVisible();

    // Anyone going to the same airport counts, wherever they live and whenever they fly.
    const second = await rider({ name: "Arjun Das" });
    await pickPortBlair(second.page);
    await expect(second.page.getByTestId("airport-rider-count")).toHaveText("1 person is looking for a ride buddy to IXZ.");
    expect(second.errors).toEqual([]);
  });

  test("Find my flight: pick the day, airport and time, narrow by destination, then tap the flight on the board", async ({ rider }) => {
    const { page, errors } = await rider({ name: "Meera Iyer" });
    await openFinder(page);
    const finder = page.getByRole("region", { name: "Find my flight" });
    const choices = finder.getByRole("group", { name: "Your choices" });
    // Add a trip opens here; the flight number box only shows once the rider asks for it.
    await expect(page.getByLabel("Flight number")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Type it instead/ })).toBeVisible();
    // The first question (the day) is in view, not hidden under the page header.
    await expect(finder.getByRole("group", { name: "Day" })).toBeInViewport({ ratio: 1 });
    // "Other date" shows the next two weeks as one-tap days, and a date box that only counts
    // once "Show flights" is tapped (phones put today in it as soon as it opens).
    await finder.getByRole("group", { name: "Day" }).getByRole("button", { name: "Other date" }).click();
    await expect(finder.getByRole("group", { name: "Next two weeks" }).getByRole("button")).toHaveCount(12);
    await expect(finder.getByRole("button", { name: "Show flights" })).toBeDisabled();
    await expect(finder.getByRole("group", { name: "Day" })).toBeVisible();
    // One question at a time; each answer folds into a pill.
    await finder.getByRole("group", { name: "Day" }).getByRole("button", { name: "Tomorrow" }).click();
    await expect(finder.getByRole("group", { name: "Day" })).toHaveCount(0);
    await expect(choices.getByRole("button", { name: "Day: Tomorrow. Change" })).toBeVisible();
    await finder.getByRole("group", { name: "Flying from" }).getByRole("button", { name: "Bengaluru" }).click();
    await finder.getByRole("button", { name: "Morning, 6 AM–12" }).click();
    await expect(finder.getByRole("group", { name: "Time" })).toHaveCount(0);
    await expect(choices.getByRole("button", { name: "Time: Morning 6 AM–12. Change" })).toBeVisible();

    // Departures board: both morning flights, the cargo flight left out, the codeshare folded in.
    const board = finder.getByRole("list", { name: "Departures" });
    await expect(board.getByRole("button")).toHaveCount(2);
    await expect(board.getByText("FX 5000")).toHaveCount(0);
    // No airline chips: riders narrow by where they're going instead.
    await expect(finder.getByRole("group", { name: "Airline" })).toHaveCount(0);
    // Only one destination (Delhi) this morning, so no "Flying to" chips.
    await expect(finder.getByRole("group", { name: "Flying to" })).toHaveCount(0);
    // Typing where you're flying to, or a flight number, narrows the board.
    const search = finder.getByRole("searchbox", { name: /Search where you.re flying to/ });
    await search.fill("del");
    await expect(board.getByRole("button")).toHaveCount(2);
    await search.fill("mumbai");
    await expect(finder.getByText('No flights to "mumbai" in this time.', { exact: false })).toBeVisible();
    await search.fill("6E 2131");
    await expect(board.getByRole("button")).toHaveCount(1);
    const row = board.getByRole("button", { name: /10:00.*Delhi/ });
    await expect(row.getByText(/also QR4774/)).toBeVisible();
    await row.click();

    // The same "Flight found" card as typing the number, with the number and date filled in.
    await expect(finder).toHaveCount(0);
    const card = page.getByRole("group", { name: "Your flight" });
    await expect(card.getByText("IndiGo 6E2131: BLR → DEL")).toBeVisible();
    // Just the card: no number and date boxes above it.
    await expect(page.getByLabel("Flight number")).toHaveCount(0);
    await expect(page.getByLabel("Leave home at")).toHaveValue(`${tomorrow()}T07:30`);
    // The card stays in view where the board was; no jump to the address (and no keyboard).
    await expect(card).toBeInViewport();
    await expect(page.getByLabel("Pickup address")).not.toBeFocused();

    // A through flight picked on the board doesn't ask which route again.
    // "Change" goes straight back to the board's first question.
    await card.getByRole("button", { name: "Change" }).click();
    await finder.getByRole("group", { name: "Day" }).getByRole("button", { name: "Tomorrow" }).click();
    // Bengaluru is remembered, so it goes straight to the time.
    await expect(choices.getByRole("button", { name: "Flying from: Bengaluru. Change" })).toBeVisible();
    await finder.getByRole("button", { name: "Morning, 6 AM–12" }).click();
    await finder.getByRole("list", { name: "Departures" }).getByRole("button", { name: /06:00.*Delhi/ }).click();
    await expect(card.getByText("Air India AI101: BLR → DEL")).toBeVisible();
    await expect(page.getByText("This flight number flies more than one route that day.")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("a flight picked on the board is filled in and saved from the board, with no lookup by number", async ({ rider }) => {
    const { page, errors } = await rider({ name: "Ravi Menon" });
    await openFinder(page);
    const finder = page.getByRole("region", { name: "Find my flight" });
    await finder.getByRole("group", { name: "Day" }).getByRole("button", { name: "Tomorrow" }).click();
    await finder.getByRole("group", { name: "Flying from" }).getByRole("button", { name: "Bengaluru" }).click();
    await finder.getByRole("button", { name: /^Afternoon/ }).click();
    // SG 8169 is only on the board: the stand-in flight service doesn't know it by number.
    await finder.getByRole("list", { name: "Departures" }).getByRole("button", { name: /14:30.*Hyderabad/ }).click();
    const card = page.getByRole("group", { name: "Your flight" });
    await expect(card.getByText("SpiceJet SG8169: BLR → HYD")).toBeVisible();
    await expect(card.getByText(/Terminal 1/)).toBeVisible();
    await expect(page.getByLabel("Leave home at")).toHaveValue(`${tomorrow()}T12:00`);

    await chooseAddress(page, "Indiranagar", "100 Feet Road");
    await page.getByRole("button", { name: "Find ride buddies" }).click();
    await tickSafetyNote(page);
    await expect(page).toHaveURL(/\/trips\/[0-9a-f-]{36}$/);
    await expect(page.getByText("SG8169 · BLR Terminal 1")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("Find my flight shows both of a city's airports, and arrivals for trips from the airport", async ({ rider }) => {
    const { page, errors } = await rider({ name: "Kiran Rao" });
    await openFinder(page);
    const finder = page.getByRole("region", { name: "Find my flight" });
    await finder.getByRole("group", { name: "Day" }).getByRole("button", { name: "Tomorrow" }).click();
    await finder.getByRole("group", { name: "Flying from" }).getByRole("button", { name: "Mumbai" }).click();
    await finder.getByRole("button", { name: "Morning, 6 AM–12" }).click();
    const board = finder.getByRole("list", { name: "Departures" });
    await expect(board.getByRole("button", { name: /08:20.*Bengaluru.*From Navi Mumbai \(NMI\)/ })).toBeVisible();
    await expect(board.getByRole("button", { name: /09:00.*Bengaluru.*From Mumbai CSMIA \(BOM\)/ })).toBeVisible();
    await board.getByRole("button", { name: /08:20.*Bengaluru/ }).click();
    await expect(page.getByRole("group", { name: "Your flight" }).getByText("Akasa Air QP1402: NMI → BLR")).toBeVisible();

    await page.getByRole("button", { name: "From the airport" }).click();
    await finder.getByRole("group", { name: "Day" }).getByRole("button", { name: "Tomorrow" }).click();
    // Mumbai was remembered; change it to Bengaluru from its pill.
    await finder.getByRole("group", { name: "Your choices" }).getByRole("button", { name: "Landing at: Mumbai. Change" }).click();
    await finder.getByRole("group", { name: "Landing at" }).getByRole("button", { name: "Bengaluru" }).click();
    await finder.getByRole("button", { name: "Morning, 6 AM–12" }).click();
    // Arrivals from two places: tap one to see only its flights.
    const arrivals = finder.getByRole("list", { name: "Arrivals" });
    await expect(arrivals.getByRole("button")).toHaveCount(2);
    await finder.getByRole("group", { name: "Flying from" }).getByRole("button", { name: "Mumbai 1", exact: true }).click();
    await expect(arrivals.getByRole("button")).toHaveCount(1);
    await arrivals.getByRole("button", { name: /10:45.*Mumbai/ }).click();
    await expect(page.getByRole("group", { name: "Your flight" }).getByText("IndiGo 6E5310: BOM → BLR")).toBeVisible();
    expect(errors).toEqual([]);
  });
});
