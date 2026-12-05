import { expect, test } from "@playwright/test";

test("connexion puis fiche client : synthèse et historique", async ({ page }) => {
  await page.goto("/login");
  await page.locator("#biz-email").fill("demo@authority.local");
  await page.locator("#biz-password").fill("DemoPass123!");
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), {
    timeout: 30_000,
  });

  await page.goto("/customers");
  const customerLink = page.getByRole("link", { name: "C-ATLAS", exact: true });
  await expect(customerLink).toBeVisible();
  await customerLink.click();

  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Fromagerie Atlas").first()).toBeVisible();
  await expect(page.getByRole("tab", { name: "Synthèse" })).toBeVisible();

  await page.getByRole("tab", { name: "Historique" }).click();
  await expect(page.getByRole("tab", { name: "Historique" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByText("Relevé de compte").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Soldes" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mouvements" })).toBeVisible();

  await page.getByRole("tab", { name: "Documents" }).click();
  await expect(page.getByRole("tab", { name: "Documents" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
  await expect(page.getByText("Fichiers liés à ce client")).toBeVisible();
  await expect(
    page
      .getByText("Aucun document rattaché.")
      .or(page.locator("table").filter({ hasText: "Titre" })),
  ).toBeVisible();

  await page.getByRole("tab", { name: "Communication" }).click();
  await expect(
    page.getByRole("tab", { name: "Communication" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("heading", { name: "Canaux", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Contacts (canaux)" }),
  ).toBeVisible();
});
