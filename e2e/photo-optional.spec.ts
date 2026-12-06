import { addTripToAirport, expect, test } from "./helpers";

test("a rider without a photo is asked for one on the trip page, and matches see 'No photo'", async ({ rider }) => {
  test.setTimeout(120_000);
  const ravi = await rider({ name: "Ravi Kumar", photo: false });
  const dev = await rider({ name: "Dev Patel" });

  await addTripToAirport(ravi.page, { search: "80 Feet", suggestion: "80 Feet Road" });
  await addTripToAirport(dev.page, { search: "Sony World", suggestion: "Sony World Junction" });

  // Dev, who has a photo, sees Ravi marked as having none.
  await dev.page.reload();
  const card = dev.page.locator(".card", { hasText: "Ravi" });
  await expect(card.getByText("No photo yet")).toBeVisible();
  await expect(card.getByRole("img", { name: "Ravi has no photo" })).toBeVisible();
  // Dev has a photo, so Dev's own trip page doesn't ask for one.
  await expect(dev.page.getByText("Add your photo")).toHaveCount(0);

  // Ravi's trip page asks for a photo next to the boarding pass, with the warning.
  await ravi.page.reload();
  const prompt = ravi.page.locator("#your-photo");
  await expect(ravi.page.getByRole("link", { name: /Add your photo\..*Add ↓/ })).toBeVisible();
  await expect(prompt.getByText("Without a photo, riders are less likely to trust you")).toBeVisible();
  await expect(prompt.getByText(/If you don.t look like your photo when you meet, riders can cancel/)).toBeVisible();
  await expect(ravi.page.getByText("Verify your boarding pass")).toBeVisible();

  // Without a photo, Ravi can still ask to share.
  await ravi.page.locator(".card", { hasText: "Dev" }).getByRole("button", { name: "Ask to share" }).click();
  await expect(ravi.page.getByText(/Request sent\. Dev has until/)).toBeVisible();

  // Adding the photo right there makes the prompt go away.
  await prompt.locator("label", { hasText: "Choose a photo" }).locator("input[type=file]").setInputFiles("e2e/files/photo.png");
  await expect(ravi.page.locator("#your-photo")).toHaveCount(0, { timeout: 20_000 });
  await expect(ravi.page.getByRole("link", { name: /Add your photo\./ })).toHaveCount(0);

  expect(ravi.errors).toEqual([]);
  expect(dev.errors).toEqual([]);
});
