import { addTripToAirport, expect, test } from "./helpers";

test("a rider sees rides outside their own filters at the end and is asked before requesting one", async ({ rider }) => {
  test.setTimeout(120_000);
  // Women get "riders of my gender only" by default; Chetan doesn't use any filter.
  const asha = await rider({ name: "Asha Rao", gender: "Woman" });
  const chetan = await rider({ name: "Chetan Iyer", gender: "Man" });

  await addTripToAirport(chetan.page, { search: "80 Feet", suggestion: "80 Feet Road" });
  // Asha's same-gender setting still holds for others: Chetan never sees her.
  await addTripToAirport(asha.page, { search: "Sony World", suggestion: "Sony World Junction" });
  await expect(asha.page.getByRole("heading", { name: "No matches yet" })).toBeVisible();

  // Asha sees Chetan at the end, marked as outside her filters.
  await expect(asha.page.getByRole("heading", { name: "Other rides available" })).toBeVisible();
  await expect(asha.page.getByText(/aren.t based on your filters \(riders of my gender only\)/)).toBeVisible();
  const card = asha.page.locator(".card", { hasText: "Chetan" });
  await expect(card.getByText("Not in your filters")).toBeVisible();

  // Asking first says it isn't her preferred choice; Back leaves it unsent.
  await card.getByRole("button", { name: "Ask to share" }).click();
  const confirm = card.getByRole("alertdialog", { name: "Not your preferred choice" });
  await expect(confirm.getByText(/Chetan isn.t the same gender as you/)).toBeVisible();
  await confirm.getByRole("button", { name: "Back" }).click();
  await expect(confirm).toHaveCount(0);
  await card.getByRole("button", { name: "Ask to share" }).click();
  await confirm.getByRole("button", { name: "Proceed" }).click();
  await expect(asha.page.getByText(/Request sent\. Chetan has until/)).toBeVisible();

  // Chetan sees who asked him and can accept.
  await chetan.page.reload();
  await expect(chetan.page.getByRole("heading", { name: "Someone wants to share with you" })).toBeVisible();
  const request = chetan.page.locator(".card", { hasText: "Asha" });
  await expect(request.getByText("Koramangala · under 1 km")).toBeVisible();
  await expect(request.getByRole("button", { name: "Accept and chat" })).toBeVisible();
  expect(asha.errors).toEqual([]);
  expect(chetan.errors).toEqual([]);
});
