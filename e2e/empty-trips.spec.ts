import { expect, ready, test } from "./helpers";

test("with no trips yet, Your trips plays the three steps and a tap jumps to one", async ({ rider }) => {
  const { page, errors } = await rider({ name: "Kavya Rao", gender: "Woman" });
  await expect(page.getByText("Where are you flying next?")).toBeVisible();
  await ready(page, "button[aria-current=step]");

  const steps = page.getByRole("button", { name: /Enter your flight number|Add your pickup address|Ask a match to share/ });
  await expect(steps).toHaveCount(3);
  // Starts on step 1, with the flight scene.
  await expect(page.getByRole("button", { name: /Enter your flight number/ })).toHaveAttribute("aria-current", "step");
  await expect(page.locator("svg[data-scene='1']")).toBeVisible();
  // Moves on by itself.
  await expect(page.locator("svg[data-scene='2']")).toBeVisible({ timeout: 8000 });

  // A tap shows that step and stays there.
  await page.getByRole("button", { name: /Ask a match to share/ }).click();
  await expect(page.getByRole("button", { name: /Ask a match to share/ })).toHaveAttribute("aria-current", "step");
  await expect(page.locator("svg[data-scene='3']")).toBeVisible();
  await page.waitForTimeout(4500);
  await expect(page.locator("svg[data-scene='3']")).toBeVisible();

  await expect(page.getByRole("link", { name: "Add your flight" })).toBeVisible();
  expect(errors).toEqual([]);
});
