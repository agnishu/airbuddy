import { expect, test } from "./helpers";

test("the landing page links to Privacy, Terms and Contact, and none is a draft", async ({ page }) => {
  await page.goto("/");
  for (const name of ["Privacy", "Terms", "Contact"]) {
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  }
  for (const path of ["/privacy", "/terms"]) {
    await page.goto(path);
    await expect(page.getByText(/Last updated/)).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/draft/i);
  }
});

test("the Contact page names the Grievance Officer and the promised reply times", async ({ page }) => {
  await page.goto("/contact");
  await expect(page.getByRole("heading", { name: "Grievance Officer" })).toBeVisible();
  await expect(page.getByText("Name: Test Officer")).toBeVisible();
  await expect(page.getByRole("link", { name: "help@airbuddy.test" }).first()).toHaveAttribute("href", "mailto:help@airbuddy.test");
  await expect(page.getByText(/within 24 hours and resolve it within 15 days/)).toBeVisible();
});

test("the Privacy page explains the 180-day record kept after an account is deleted", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByText(/keep for 180\s+days/)).toBeVisible();
  await page.getByRole("link", { name: "Grievance Officer" }).click();
  await expect(page).toHaveURL(/\/contact#grievance$/);
});
