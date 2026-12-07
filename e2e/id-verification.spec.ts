import { addTripToAirport, admin, expect, test } from "./helpers";

test("after adding a trip, a rider can verify their ID once with DigiLocker; matches see 'ID verified'", async ({ rider }) => {
  test.setTimeout(120_000);
  const ravi = await rider({ name: "Ravi Kumar" });
  const dev = await rider({ name: "Dev Patel" });

  // Not part of sign-up: the Profile page offers it as optional.
  await ravi.page.goto("/profile");
  await expect(ravi.page.getByText("Verify your ID (optional)")).toBeVisible();

  await addTripToAirport(ravi.page, { search: "80 Feet", suggestion: "80 Feet Road" });
  await addTripToAirport(dev.page, { search: "Sony World", suggestion: "Sony World Junction" });

  // The trip page offers it after the trip is added.
  await expect(ravi.page.getByText("Get more riders to say yes")).toBeVisible();
  const tripUrl = ravi.page.url();
  await ravi.page.getByRole("button", { name: "Verify with DigiLocker" }).click();

  // DigiLocker (stand-in) sends Ravi back; name and gender come from the ID.
  await expect(ravi.page.getByText("You're ID verified")).toBeVisible({ timeout: 20_000 });
  await expect(ravi.page.getByText("We've updated your name to Ravi Kumar Sharma, to match your ID.")).toBeVisible();
  await ravi.page.getByRole("link", { name: "Back to your trip" }).click();
  await expect(ravi.page).toHaveURL(tripUrl);
  await expect(ravi.page.getByText("Get more riders to say yes")).toHaveCount(0);

  // Once per profile: the Profile page shows the badge instead of the offer.
  await ravi.page.goto("/profile");
  await expect(ravi.page.getByText("Ravi Kumar Sharma")).toBeVisible();
  await expect(ravi.page.getByText("Verify your ID (optional)")).toHaveCount(0);
  await expect(ravi.page.getByText("Your name and gender come from your ID (DigiLocker).")).toBeVisible();

  // Dev sees the badge on Ravi's card, with only the first name.
  await dev.page.reload();
  const card = dev.page.locator(".card", { hasText: "Ravi" });
  await expect(card.getByText("ID verified")).toBeVisible();
  await expect(card.getByText("Sharma")).toHaveCount(0);

  // Only a yes/no and a date is kept: nothing from the ID itself.
  const { data } = await admin().from("profiles").select("id_verified_at, full_name, gender").eq("full_name", "Ravi Kumar Sharma").single();
  expect(data?.id_verified_at).toBeTruthy();
  expect(data?.gender).toBe("male");

  expect(ravi.errors).toEqual([]);
  expect(dev.errors).toEqual([]);
});
