import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, page, baseURL }) => {
  await context.addCookies([
    { name: "authority_locale", value: "fr", url: baseURL! },
  ]);
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "authority-locale",
      JSON.stringify({ state: { locale: "fr" }, version: 0 }),
    );
  });
});

const legacyPayload = "AUTH1~11111111~FA-2026-0001~1234567890abcdef";
const payload = "AUTH2~11111111~FA-2026-0001~11111111-2222-4333-8444-555555555555~1234567890abcdef";
const valid = {
  found: true,
  status: "VALID",
  signatureValid: true,
  requiresAuth: false,
  docType: "INVOICE",
  docNumber: "FA-2026-0001",
  issuedAt: "2026-12-08T10:00:00Z",
  company: { code: "TEST", legalName: "Société de test" },
};
const restricted = {
  found: true,
  status: "AUTH_REQUIRED",
  signatureValid: false,
  requiresAuth: true,
  docType: null,
  docNumber: null,
  issuedAt: null,
  company: null,
};

for (const code of [legacyPayload, payload]) {
  test(`code signé ${code.split("~")[0]} : distinguer sceau et contenu`, async ({ page }) => {
    await page.route("**/api/v1/doc-seal/verify?*", (route) => route.fulfill({ json: valid }));
    await page.goto(`/verify?d=${encodeURIComponent(code)}`);
    await expect(page.getByText("Document authentique", { exact: true })).toBeVisible();
    await expect(page.getByText("Code signé vérifié. Déposez le PDF pour vérifier aussi son contenu.")).toBeVisible();
    await page.getByRole("button", { name: "Vérifier un autre document" }).click();
    await expect(page.getByLabel("Code du QR ou n° du document")).toHaveValue("");
  });
}

test("document restreint : vérifier avec la session autorisée", async ({ page }) => {
  let authenticatedRequests = 0;
  await page.route("**/api/v1/doc-seal/verify?*", (route) => route.fulfill({ json: restricted }));
  await page.route("**/api/v1/doc-seal/verify-auth?*", (route) => {
    authenticatedRequests++;
    return route.fulfill({ json: valid });
  });
  await page.goto(`/verify?d=${encodeURIComponent(payload)}`);
  await expect(page.getByText("Document authentique", { exact: true })).toBeVisible();
  expect(authenticatedRequests).toBeGreaterThan(0);
});

for (const status of [401, 403]) {
  test(`document restreint : refus ${status} sans divulgation`, async ({ page }) => {
    await page.route("**/api/v1/doc-seal/verify?*", (route) => route.fulfill({ json: restricted }));
    await page.route("**/api/v1/doc-seal/verify-auth?*", (route) => route.fulfill({ status, json: { message: "Accès refusé" } }));
    await page.goto(`/verify?d=${encodeURIComponent(payload)}`);
    await expect(page.getByText("Vérification restreinte", { exact: true })).toBeVisible();
    await expect(page.getByText("Société de test")).toHaveCount(0);
    await expect(page.getByText("Document authentique", { exact: true })).toHaveCount(0);
  });
}

test("numéro seul : ne pas affirmer que le fichier est authentique", async ({ page }) => {
  await page.route("**/api/v1/doc-seal/verify-uid?*", (route) => route.fulfill({ json: valid }));
  await page.goto("/verify?uid=FA-2026-0001");
  await expect(page.getByText("Sceau enregistré", { exact: true })).toBeVisible();
  await expect(page.getByText("Ce numéro figure au registre. Le numéro seul ne prouve pas l’authenticité du fichier.")).toBeVisible();
  await expect(page.getByText("Document authentique", { exact: true })).toHaveCount(0);
});

test("URL du QR : extraire le payload sans visiter le site fourni", async ({ page }) => {
  let received = "";
  await page.route("**/api/v1/doc-seal/verify?*", (route) => {
    received = new URL(route.request().url()).searchParams.get("d") ?? "";
    return route.fulfill({ json: valid });
  });
  await page.goto("/verify");
  await page.getByLabel("Code du QR ou n° du document").fill(`https://example.test/verify?d=${encodeURIComponent(payload)}`);
  await page.getByRole("button", { name: "Vérifier", exact: true }).click();
  await expect(page.getByText("Document authentique", { exact: true })).toBeVisible();
  expect(received).toBe(payload);
});

for (const state of [
  { status: "VALID", fileMatch: true, title: "Document authentique" },
  { status: "SIGNATURE_INVALID", fileMatch: false, title: "Signature non conforme" },
  { status: "UNVERIFIABLE", fileMatch: null, title: "Fichier non vérifiable" },
]) {
  test(`dépôt PDF : ${state.status}`, async ({ page }) => {
    await page.route("**/api/v1/doc-seal/verify-file", (route) => route.fulfill({
      json: { ...valid, status: state.status, signatureValid: state.fileMatch === true, fileMatch: state.fileMatch },
    }));
    await page.goto("/verify");
    await page.getByLabel("ou déposez le PDF émis").setInputFiles({
      name: "audit.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7 audit fixture"),
    });
    await page.getByRole("button", { name: "Vérifier", exact: true }).click();
    await expect(page.getByText(state.title, { exact: true })).toBeVisible();
    if (state.status !== "VALID") {
      await expect(page.getByText("Document authentique", { exact: true })).toHaveCount(0);
    }
  });
}

for (const status of ["VALID", "SIGNATURE_INVALID"] as const) {
  test(`PDF avec QR : transmettre le code et afficher ${status}`, async ({ page }) => {
    await page.route("**/api/v1/doc-seal/verify-file", (route) => {
      const body = route.request().postDataBuffer()?.toString();
      expect(body).toContain('name="d"');
      expect(body).toContain(payload);
      expect(body).toContain("%PDF-1.7 audit fixture");
      return route.fulfill({ json: { ...valid, status, signatureValid: status === "VALID", fileMatch: status === "VALID" } });
    });
    await page.goto("/verify");
    await page.getByLabel("Code du QR ou n° du document").fill(payload);
    await page.getByLabel("ou déposez le PDF émis").setInputFiles({
      name: "audit.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7 audit fixture"),
    });
    await page.getByRole("button", { name: "Vérifier", exact: true }).click();
    await expect(page.getByText(status === "VALID" ? "Document authentique" : "Signature non conforme", { exact: true })).toBeVisible();
  });
}

test("numéro ambigu : erreur explicite puis nouvelle vérification", async ({ page }) => {
  await page.route("**/api/v1/doc-seal/verify-uid?*", (route) => route.fulfill({
    status: 409, json: { message: "Numéro ambigu : utilisez le QR ou déposez le PDF." },
  }));
  await page.goto("/verify?uid=FA-2026-0001");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Numéro ambigu : utilisez le QR ou déposez le PDF.");
  await expect(page.getByRole("button", { name: "Vérifier", exact: true })).toBeVisible();
});

test("panne API : ne pas annoncer un code invalide", async ({ page }) => {
  await page.route("**/api/v1/doc-seal/verify?*", (route) => route.fulfill({ status: 503, body: "Service unavailable" }));
  await page.goto(`/verify?d=${encodeURIComponent(payload)}`);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Service de vérification indisponible. Réessayez plus tard.");
});

test("PDF restreint : réutiliser le fichier pour la vérification authentifiée", async ({ page }) => {
  await page.route("**/api/v1/doc-seal/verify-file", (route) => route.fulfill({ json: restricted }));
  await page.route("**/api/v1/doc-seal/verify-file-auth", (route) => {
    expect(route.request().postDataBuffer()?.toString()).toContain("%PDF-1.7 audit fixture");
    expect(route.request().postDataBuffer()?.toString()).toContain(payload);
    return route.fulfill({ json: { ...valid, fileMatch: true } });
  });
  await page.goto("/verify");
  await page.getByLabel("Code du QR ou n° du document").fill(payload);
  await page.getByLabel("ou déposez le PDF émis").setInputFiles({
    name: "audit.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7 audit fixture"),
  });
  await page.getByRole("button", { name: "Vérifier", exact: true }).click();
  await expect(page.getByText("Document authentique", { exact: true })).toBeVisible();
  await expect(page.getByText("Identique", { exact: true })).toBeVisible();
});

test("panne réseau : conserver une possibilité de réessai", async ({ page }) => {
  await page.route("**/api/v1/doc-seal/verify?*", (route) => route.abort());
  await page.goto(`/verify?d=${encodeURIComponent(payload)}`);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Service de vérification indisponible");
  await expect(page.getByLabel("Code du QR ou n° du document")).toBeVisible();
});
