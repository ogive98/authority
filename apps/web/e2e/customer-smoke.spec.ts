import { expect, test, type Page } from "@playwright/test";
import type { CustomerFiscal } from "../src/lib/customers";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

let runtimeErrors: string[];

test.beforeEach(async ({ page, context }) => {
  // L'interface est bilingue FR/IT ; la locale par défaut est l'italien.
  // Les libellés assertés ici sont français : on fixe le cookie ET l'état
  // persisté du store (qui réécrit le cookie à l'hydratation).
  await context.addCookies([
    { name: "authority_locale", value: "fr", url: BASE_URL },
  ]);
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "authority-locale",
      JSON.stringify({ state: { locale: "fr" }, version: 0 }),
    );
  });
  runtimeErrors = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("console", (message) => {
    if (/Encountered two children with the same key/.test(message.text())) {
      runtimeErrors.push(message.text());
    }
  });
  await page.goto("/login");
  await page.locator("#biz-email").fill("demo@authority.local");
  await page.locator("#biz-password").fill("DemoPass123!");
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), {
    timeout: 30_000,
  });
});

test.afterEach(() => {
  expect(runtimeErrors).toEqual([]);
});

async function openCustomer(page: Page) {
  await page.goto("/customers");
  const customerLink = page.getByRole("link", { name: "C-ATLAS", exact: true });
  await expect(customerLink).toBeVisible();
  await customerLink.click();

  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Fromagerie Atlas").first()).toBeVisible();
  await expect(page.getByRole("tab", { name: "Synthèse" })).toBeVisible();
}

test("connexion puis fiche client : quatre onglets et cache", async ({ page }) => {
  const requests = { documents: 0, communications: 0 };
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (/\/customers\/[^/]+\/documents$/.test(path)) requests.documents++;
    if (/\/customers\/[^/]+\/communications$/.test(path)) requests.communications++;
  });
  await openCustomer(page);
  expect(requests).toEqual({ documents: 0, communications: 0 });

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
  expect(requests).toEqual({ documents: 1, communications: 1 });

  await page.getByRole("tab", { name: "Documents" }).click();
  await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Canaux", exact: true })).toHaveCount(0);
  await page.getByRole("tab", { name: "Communication" }).click();
  await expect(page.getByRole("heading", { name: "Canaux", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Documents" })).toHaveCount(0);
  expect(requests).toEqual({ documents: 1, communications: 1 });
});

test("historique : dates conservées, période complète et export CSV", async ({ page }) => {
  await openCustomer(page);
  await page.getByRole("tab", { name: "Historique" }).click();
  await expect(page.getByRole("heading", { name: "Soldes" })).toBeVisible();
  await page.getByLabel("Du", { exact: true }).fill("2026-01-01");
  await page.getByLabel("Au", { exact: true }).fill("2026-12-31");
  const filtered = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith("/statement") &&
      url.searchParams.get("from") === "2026-01-01" &&
      url.searchParams.get("to") === "2026-12-31";
  });
  await page.getByRole("button", { name: "Actualiser", exact: true }).click();
  expect((await filtered).ok()).toBe(true);
  await expect(page.getByRole("heading", { name: "Soldes" })).toBeVisible();

  await page.getByRole("tab", { name: "Documents" }).click();
  await page.getByRole("tab", { name: "Historique" }).click();
  await expect(page.getByLabel("Du", { exact: true })).toHaveValue("2026-01-01");
  await expect(page.getByLabel("Au", { exact: true })).toHaveValue("2026-12-31");
  for (let attempt = 0; attempt < 2; attempt++) {
    const complete = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname.endsWith("/statement") && !url.search;
    });
    await page.getByRole("button", { name: "Période complète" }).click();
    expect((await complete).ok()).toBe(true);
    await expect(page.getByLabel("Du", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Au", { exact: true })).toHaveValue("");
    await expect(page.getByRole("heading", { name: "Soldes" })).toBeVisible();
  }

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^releve-C-ATLAS-.*\.csv$/);
  const stream = await download.createReadStream();
  expect(stream).not.toBeNull();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  const csv = Buffer.concat(chunks).toString("utf8");
  expect(csv).toContain("Date;Type d'opération;N°;Facture;Échéance");
  expect(csv).toContain(";Totaux;");
});

test("communication : retour sur l’onglet après une panne réseau", async ({ page }) => {
  let attempts = 0;
  await page.route(/\/api\/v1\/customers\/[^/]+\/communications\?/, async (route) => {
    attempts++;
    if (attempts === 1) await route.abort("failed");
    else await route.continue();
  });
  await openCustomer(page);
  await page.getByRole("tab", { name: "Communication" }).click();
  await expect(page.getByText("Réseau indisponible.", { exact: true })).toBeVisible();
  expect(attempts).toBe(1);
  await page.getByRole("tab", { name: "Synthèse" }).click();
  await page.getByRole("tab", { name: "Communication" }).click();
  await expect(page.getByRole("heading", { name: "Canaux", exact: true })).toBeVisible();
  expect(attempts).toBe(2);
});

test("fiscalité : brouillon, conflit et dérogation sur API simulée", async ({ page }) => {
  let fiscal: CustomerFiscal = {
    customerId: "customer-test",
    taxId: "TEST-MF",
    profile: {
      id: "profile-test", fiscalRegime: "réel", vatLiable: true,
      fiscalStatus: null, fiscalCategory: null, withholdingArEnabled: false,
      notes: null, version: 1,
    },
    overrides: [],
    availableCodes: [{
      id: "tax-test", code: "TVA-TEST", label: "TVA de test",
      kind: "VAT", status: "ACTIVE", active: true,
    }],
  };
  const profileWrites: Record<string, unknown>[] = [];
  const overrideWrites: Record<string, unknown>[] = [];
  let deletions = 0;
  await page.route(/\/api\/v1\/customers\/[^/]+\/fiscal(?:\/.*)?$/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "GET") {
      await route.fulfill({ json: fiscal });
    } else if (request.method() === "PUT" && path.endsWith("/fiscal")) {
      const body = request.postDataJSON();
      profileWrites.push(body);
      if (profileWrites.length === 1) {
        await route.fulfill({ status: 409, json: { message: "Conflit de version simulé." } });
      } else {
        fiscal = { ...fiscal, profile: { ...fiscal.profile, ...body, version: 2 } };
        await route.fulfill({ json: fiscal });
      }
    } else if (request.method() === "PUT" && path.endsWith("/overrides")) {
      const body = request.postDataJSON();
      overrideWrites.push(body);
      fiscal = { ...fiscal, overrides: [{
        id: "override-test", taxCodeId: body.taxCodeId, taxCode: "TVA-TEST",
        taxLabel: "TVA de test", kind: "VAT", ruleStatus: "ACTIVE",
        mode: body.mode, source: "MANUAL", validFrom: null, validTo: null,
        justification: body.justification, reference: body.reference,
        documentId: null, comment: null, version: 1,
      }] };
      await route.fulfill({ json: fiscal });
    } else if (request.method() === "DELETE" && path.endsWith("/overrides/tax-test")) {
      deletions++;
      fiscal = { ...fiscal, overrides: [] };
      await route.fulfill({ json: fiscal });
    } else {
      await route.abort();
      throw new Error(`Requête fiscale inattendue : ${request.method()} ${path}`);
    }
  });

  await openCustomer(page);
  const panel = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Fiscalité", exact: true }),
  });
  await expect(panel.getByLabel("Régime", { exact: true })).toHaveValue("réel");
  await panel.getByLabel("Régime", { exact: true }).fill("  forfait  ");
  await panel.getByLabel("Notes", { exact: true }).fill("Brouillon fiscal");
  await panel.getByLabel("Assujetti TVA").selectOption("false");
  await page.getByRole("tab", { name: "Historique" }).click();
  await page.getByRole("tab", { name: "Synthèse" }).click();
  await expect(panel.getByLabel("Régime", { exact: true })).toHaveValue("  forfait  ");
  await expect(panel.getByLabel("Notes", { exact: true })).toHaveValue("Brouillon fiscal");
  await expect(panel.getByLabel("Assujetti TVA")).toHaveValue("false");
  await panel.getByRole("button", { name: "Enregistrer le fiscal" }).click();
  await expect(panel.getByText("Conflit de version simulé.")).toBeVisible();
  await expect(panel.getByLabel("Notes", { exact: true })).toHaveValue("Brouillon fiscal");
  await panel.getByRole("button", { name: "Enregistrer le fiscal" }).click();
  await expect(panel.getByText("Conflit de version simulé.")).toHaveCount(0);
  await expect(panel.getByLabel("Régime", { exact: true })).toHaveValue("forfait");
  expect(profileWrites).toHaveLength(2);
  expect(profileWrites[1]).toMatchObject({ fiscalRegime: "forfait", vatLiable: false, notes: "Brouillon fiscal", version: 1 });

  await panel.locator("select").filter({ has: page.locator('option[value="tax-test"]') }).selectOption("tax-test");
  await panel.getByRole("button", { name: "Appliquer", exact: true }).click();
  await expect(panel.getByText("Justification obligatoire pour Toujours / Jamais / Confirmer.")).toBeVisible();
  expect(overrideWrites).toHaveLength(0);
  await panel.getByPlaceholder("Justification", { exact: true }).fill("Certificat de test");
  await panel.getByPlaceholder("Référence (décision, certificat…)").fill("TEST-001");
  await panel.getByRole("button", { name: "Appliquer", exact: true }).click();
  const overrideRow = panel.getByRole("row").filter({ hasText: "Certificat de test" });
  await expect(overrideRow).toBeVisible();
  expect(overrideWrites).toEqual([{
    taxCodeId: "tax-test", mode: "NEVER", justification: "Certificat de test", reference: "TEST-001",
  }]);
  await expect(panel.getByPlaceholder("Justification", { exact: true })).toHaveValue("");
  await overrideRow.getByRole("button", { name: "Auto", exact: true }).click();
  await expect(panel.getByText("Aucune dérogation — le moteur applique les règles ACTIVE.")).toBeVisible();
  expect(deletions).toBe(1);
});
