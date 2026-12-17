# Registre des identifiants Dxxx

Inventaire mécanique des références `Dxxx` présentes dans le code (API, Web, Electron, AUTHORITY X).
Chaque ligne donne l'identifiant, le nombre d'occurrences dans le code, la première référence retenue
(commentaire porteur quand il existe) et le libellé indicatif tiré de ce contexte. La décision canonique
elle-même ne vit pas dans ce dépôt : ce registre sert à retrouver où chaque décision est appliquée.

Régénérer : recherche de la regex `D[0-9]{3}` (bornée par des limites de mot) dans `apps/api/src`, `apps/web/src`, `apps/electron`, `apps/authority-x/src`.

Total : **190 identifiants**, **1420 occurrences**.

## D000 – D049

| ID | Occ. | Première référence | Libellé indicatif (contexte) |
|---|---:|---|---|
| D016 | 1 | `apps/web/src/app/dev/tokens/page.tsx:256` | Teal sobre (D016) · tint ops |

## D050 – D099

| ID | Occ. | Première référence | Libellé indicatif (contexte) |
|---|---:|---|---|
| D058 | 1 | `apps/web/src/app/(shell)/thunder/page.tsx:6` | Thunder Core Command Center — orchestration + monitoring (D058 / D294). |
| D060 | 7 | `apps/api/src/entitlements/entitlement-evaluator.service.ts:17` | Terrain stub for Control Plane entitlements (D060/01d). |
| D072 | 2 | `apps/web/src/lib/help-guide-catalog.ts:1601` | "Finance ≠ Accounting (D072) — pont Thunder, pas de double saisie.", |
| D080 | 1 | `apps/api/src/repair/repair-erp.controller.ts:34` | ERP métier Repair — Utility Cube module (D080). |
| D081 | 1 | `apps/api/src/repair/repair.deepen.spec.ts:8` | describe('Repair deepen helpers (D081)', () => { |
| D085 | 5 | `apps/api/src/repair/catalogs/scenarios.catalog.ts:796` | Recovery / code plane — permanently BLOCKED (D085) |
| D086 | 3 | `apps/api/src/repair/engines/reset.engine.ts:149` | D085/D086: SAFE/LOW only — cache scope applies allowlisted Redis invalidate. |
| D087 | 1 | `apps/electron/resources/api/prisma-schema/seed.js:2329` | "Promesse d\xE9mo collections (D087)" |
| D088 | 4 | `apps/api/src/modules-registry/catalog/manifests/tax.manifest.ts:4` | Tax Engine (D088 + D259) — Tunisia VAT catalog + fiscal calculate. |
| D090 | 4 | `apps/api/src/modules-registry/catalog/manifests/tax.manifest.ts:5` | FODEC / timbre / RAS / TEJ remain Prefs VALIDATED only (D090/D092/D246). |
| D091 | 2 | `apps/api/src/settings/settings.service.ts:197` | Préférences → Expertise légale (D090/D091). |
| D092 | 5 | `apps/api/src/finance/finance.controller.ts:87` | FODEC / timbre / RAS / TEJ readiness (D092 + D246). |
| D093 | 1 | `apps/api/src/finance/invoice.service.spec.ts:38` | describe('InvoiceService expertise surcharges (D093)', () => { |
| D096 | 1 | `apps/api/src/inventory/inventory.dto.ts:40` | Required when product.trackLot = true (D096). |
| D098 | 3 | `apps/electron/resources/portal/_next/static/chunks/153-cb995db82cd0e3ca.js:1` | "use strict";(self.webpackChunk_N_E=self.webpackChunk_N_E\|\|[]).push([[153],{1913:(e,i,a)=>{a.d(i,{S:()=>B});let o=JSON.parse('{"Accueil":"Home","Fi... |

## D100 – D149

| ID | Occ. | Première référence | Libellé indicatif (contexte) |
|---|---:|---|---|
| D100 | 6 | `apps/api/src/inventory/inventory.constants.ts:29` | Company settings — generation hour in Africa/Tunis (D100). Paramétrable Préférences. |
| D101 | 2 | `apps/api/src/inventory/inventory.daily-lot.scheduler.ts:27` | D101 — at the configured Tunis hour, enqueue the Thunder daily-lots job. |
| D102 | 4 | `apps/api/src/inventory/inventory.service.ts:959` | D102 — one OPEN lot per ACTIVE product with shelfLifeDays for packDate (Tunis day). |
| D105 | 2 | `apps/api/src/inventory/inventory.service.ts:1134` | D105 — last 30 calendar days of certificat snapshots (+ backfill from live). |
| D107 | 1 | `apps/api/src/inventory/inventory.service.ts:1238` | D107 — customers eligible for salubrité send (flags on fiche client). |
| D111 | 2 | `apps/api/src/modules-registry/catalog/manifests/attendance.manifest.ts:64` | hide from métier rail (D111 / D218 UX: not a parallel module icon). |
| D112 | 2 | `apps/api/src/identity/business-roles.ts:2` | Fixed company business roles (D112). |
| D114 | 1 | `apps/api/src/identity/auth.service.ts:309` | Me payload with company-scoped business role (D114). |
| D115 | 1 | `apps/web/src/lib/dev-light.ts:2` | Local RAM relief (D115) — client shell side. |
| D118 | 2 | `apps/api/src/identity/users.dto.ts:40` | Invite without password — user sets MDP via /invite/:token (D118). |
| D121 | 1 | `apps/api/src/identity/users.service.ts:51` | Present when status=INVITED and invite not consumed (D121). |
| D128 | 3 | `apps/api/src/inventory/inventory.controller.ts:268` | D128 — Word model (OOXML zip stored as template.zip). |
| D129 | 3 | `apps/api/src/identity/invite.service.ts:27` | True when SMTP sent the invite successfully (D129). |
| D131 | 2 | `apps/api/src/identity/invite.service.ts:43` | Public for mail-status UI (D131/D136). |
| D136 | 5 | `apps/api/src/identity/identity-settings.constants.ts:2` | Company settings for invitations + SMTP (D136). |
| D137 | 3 | `apps/api/src/settings/settings.constants.ts:53` | Never echoed in getEffective / audit payloads (D137). Empty PUT keeps previous. |
| D146 | 1 | `apps/api/src/settings/settings.service.spec.ts:482` | describe('Envois value types (D146/D147)', () => { |
| D147 | 1 | `apps/api/src/settings/settings.service.spec.ts:482` | describe('Envois value types (D146/D147)', () => { |
| D148 | 1 | `apps/api/src/settings/settings.service.spec.ts:587` | describe('SMTP pass write-only (D137/D148)', () => { |

## D150 – D199

| ID | Occ. | Première référence | Libellé indicatif (contexte) |
|---|---:|---|---|
| D150 | 3 | `apps/api/src/settings/settings.controller.ts:148` | D150/D154 — SMTP test to current admin (Préférences → Envois). |
| D154 | 3 | `apps/api/src/settings/settings.controller.ts:148` | D150/D154 — SMTP test to current admin (Préférences → Envois). |
| D156 | 2 | `apps/api/src/identity/update-me.dto.ts:28` | Required when setting a new password. Floor 6 = prefs min; company may be higher (D156). |
| D157 | 3 | `apps/api/src/identity/identity.controller.ts:155` | D157 — stream own profile photo (session cookie). |
| D158 | 2 | `apps/api/src/identity/update-me.dto.ts:41` | HTTPS avatar URL, or empty string to clear external/local URL (D158). |
| D159 | 1 | `apps/web/src/components/shell/module-feature-list.tsx:292` | @deprecated alias — D159/D160 |
| D160 | 2 | `apps/web/src/app/layout.tsx:13` | Aggressive modern UI sans — readable at ERP density (D160). Self-hosted (latin). |
| D162 | 3 | `apps/api/src/settings/settings.constants.ts:169` | Ops calculator unlock PIN (D162/D170). |
| D165 | 3 | `apps/web/src/lib/home-kpis.ts:2` | Home Mission Control KPIs (D165/D168) — scoped to selected module. |
| D166 | 5 | `apps/web/src/hooks/use-me-registry.ts:47` | Always defined — rail icons never depend on a failed fetch. Localized (D166). |
| D168 | 2 | `apps/web/src/components/shell/home-widgets.tsx:102` | Live KPI strip — scoped to selected module (D168/D294). Live values only. |
| D170 | 2 | `apps/api/src/settings/settings.constants.ts:61` | Company-scoped only — no USER override (D170/D180/D194/D203). |
| D173 | 1 | `apps/api/src/production/production.constants.ts:10` | Product trackLot requires lotIn / lotOut on declare (D173). |
| D174 | 1 | `apps/api/src/customers/customers.dto.ts:554` | D174 — negotiated HT unit price (TND). |
| D176 | 2 | `apps/api/src/finance/invoice.service.ts:1038` | With `shipmentId`: idempotent per shipment (multi-BL / D176). |
| D177 | 1 | `apps/api/src/sales/sales.service.ts:54` | Delivery progress derived from line deliveredQty (D177) — not a DB status. |
| D179 | 5 | `apps/api/src/accounting/accounting-gl-mapping.resolver.ts:69` | Resolve Finance→GL account/journal codes (D179). |
| D180 | 7 | `apps/api/src/accounting/accounting.constants.ts:89` | Company prefs — CoA / journal codes for Finance→GL (D179/D180/D193/D273). |
| D181 | 5 | `apps/api/src/finance/finance.controller.ts:170` | D181 — AR aging buckets for customer hub. |
| D182 | 5 | `apps/api/src/finance/collection-schedule.resolver.ts:12` | Company collection schedule (D182) — days past due milestones. |
| D183 | 2 | `apps/api/src/finance/invoice.service.ts:815` | Cancel invoice (D183). DRAFT/ISSUED → CANCELLED. |
| D184 | 3 | `apps/web/src/components/shell/app-shell.tsx:19` | Enterprise OS shell (D184) — topbar; sidebar + main + dock (online/sync/resources). |
| D185 | 6 | `apps/api/src/finance/credit-pressure.resolver.ts:22` | Company credit warn ratio (D185) — outstanding / limit. |
| D187 | 2 | `apps/api/src/finance/payment.service.ts:540` | Public reverse (D187) — POSTED → REVERSED, restore AR allocations, |
| D188 | 3 | `apps/web/src/components/a/a-button.tsx:7` | AUTHORITY button — D294; auto-localizes string children (D188). |
| D189 | 3 | `apps/api/src/finance/finance.controller.ts:651` | D189 — multi-bank accounts + soft statement match (no GL). |
| D190 | 4 | `apps/api/src/finance/finance.controller.ts:901` | D190 — human-gated dunning (mailto / wa.me). |
| D191 | 5 | `apps/api/src/finance/bank-csv.ts:2` | Bank statement CSV parser (D191). |
| D192 | 1 | `apps/api/src/finance/finance.dto.ts:256` | Credit note / avoir V0 (D192) — invoice-linked only. |
| D193 | 8 | `apps/api/src/accounting/accounting.constants.ts:89` | Company prefs — CoA / journal codes for Finance→GL (D179/D180/D193/D273). |
| D194 | 9 | `apps/api/src/finance/dunning-settings.constants.ts:2` | Finance dunning channel settings (D194/D201) — dedicated SMTP + WA Cloud templates. |
| D195 | 2 | `apps/api/src/hr/cnss-calc.ts:4` | Pure CNSS preview math (D195). |
| D196 | 1 | `apps/api/src/hr/irpp-calc.ts:2` | Pure IRPP math (D196/D202). |
| D197 | 7 | `apps/api/src/accounting/accounting-gl-mapping.resolver.ts:149` | Human company Prefs override for `accounting.gl.bank` (D197). |
| D198 | 2 | `apps/api/src/accounting/finance-gl-posting.service.ts:1129` | Period for Finance→GL (D198): must cover entryDate and be OPEN. |

## D200 – D249

| ID | Occ. | Première référence | Libellé indicatif (contexte) |
|---|---:|---|---|
| D200 | 1 | `apps/web/src/components/hr/bulletin-print-sheet.tsx:1` | Shared bulletin print sheet (D200/D202) — CSS print + abatement lines. |
| D201 | 8 | `apps/api/src/finance/dunning-settings.constants.ts:2` | Finance dunning channel settings (D194/D201) — dedicated SMTP + WA Cloud templates. |
| D202 | 7 | `apps/api/src/hr/bulletin-pdf.service.ts:34` | Server PDF for HR bulletin (D202) — HTML → Chromium, minimal legal layout. |
| D203 | 27 | `apps/api/src/accounting/patch-entry-sample.ts:44` | Same ranking as web `filterEntriesByPatchRules` (D203/D208). |
| D204 | 1 | `apps/api/src/settings/settings.controller.ts:75` | D204 — Admin société (settings.company.write) peut écrire ROLE overrides. |
| D205 | 4 | `apps/api/src/finance/finance.controller.ts:705` | D205 — AP disbursements (vendorName free text). |
| D206 | 6 | `apps/api/src/finance/wa-webhook.controller.ts:18` | Public Meta WhatsApp Cloud webhook (D206). |
| D207 | 1 | `apps/api/src/hr/levy-calc.ts:4` | Pure TFP / FOPROLOS employer levy math (D207). |
| D208 | 6 | `apps/api/src/accounting/patch-entry-sample.ts:44` | Same ranking as web `filterEntriesByPatchRules` (D203/D208). |
| D209 | 2 | `apps/api/src/hr/hr-document.service.ts:15` | Employee dossier files via Documents (D209) — INTERNAL + HR_EMPLOYEE. |
| D211 | 1 | `apps/web/src/components/hr/hr-upcoming-lots.tsx:17` | Roadmap only — no fake controls (D211). Congés V0 shipped D218. |
| D213 | 2 | `apps/api/src/hr/hr.controller.ts:158` | Identity accounts assigned to this company — for employee link picker (D213). |
| D214 | 1 | `apps/api/src/hr/hr.service.ts:843` | Site must belong to the same company and not be soft-deleted (D214). |
| D215 | 2 | `apps/api/src/hr/doc-kind.service.ts:21` | Company dossier kinds — empty until human; never seed CIN/contrat (D215). |
| D216 | 4 | `apps/api/src/hr/contract-pdf.service.ts:28` | Contract PDF (D216/D217) — factual fields + Prefs skeleton or catalogue template. |
| D217 | 12 | `apps/api/src/hr/attestation-pdf.service.ts:28` | Work attestation PDF (D217) — requires ACTIVE contract. |
| D218 | 8 | `apps/api/src/modules-registry/catalog/manifests/attendance.manifest.ts:4` | Attendance leave V0 (D218) — request / approve absences. |
| D219 | 5 | `apps/api/src/hr/hr-identity-provision.service.ts:20` | D219 — provision Identity ACTIVE + role `employee` for a new HrEmployee. |
| D220 | 3 | `apps/api/src/attendance/attendance.service.ts:40` | Unified calendar row (D220) — leave green / unpaid red / penalty orange. |
| D221 | 5 | `apps/api/src/employee-portal/employee-portal.controller.ts:454` | D221 — own bulletins only (requires `hr` ENABLED). |
| D222 | 4 | `apps/api/src/hr/hr.controller.ts:505` | D222 — company bank accounts usable for salary transfer orders. |
| D223 | 4 | `apps/api/src/sales/sales.service.spec.ts:306` | it('list accepts optional status filter (D223)', async () => { |
| D224 | 3 | `apps/electron/resources/portal/_next/static/chunks/153-cb995db82cd0e3ca.js:1` | "use strict";(self.webpackChunk_N_E=self.webpackChunk_N_E\|\|[]).push([[153],{1913:(e,i,a)=>{a.d(i,{S:()=>B});let o=JSON.parse('{"Accueil":"Home","Fi... |
| D225 | 12 | `apps/web/src/components/a/a-detail-grid.tsx:14` | Detail layout — primary workspace + optional in-page context column (D225). |
| D228 | 3 | `apps/web/src/components/ui/badge.tsx:5` | Pastel status badges — tight radius (D228), not pill chrome. |
| D229 | 1 | `apps/web/src/lib/help-guide-catalog.ts:2` | Exhaustive AUTHORITY Help / User Guide — FR source + IT overlay (D229). |
| D230 | 1 | `apps/web/src/lib/help-guide-catalog.ts:5` | D230 — mandatory:** every new user-facing feature must extend this catalog |
| D231 | 2 | `apps/api/src/employee-portal/employee-portal.controller.ts:236` | D231 — Accueil KPI (own only). |
| D232 | 5 | `apps/api/src/employee-portal/employee-portal.controller.ts:215` | D232 — update own bank coords (RIB TN checksum). |
| D236 | 2 | `apps/api/src/finance/finance.controller.ts:734` | D236 / D250 — AP vendor bills (optional supplier master link, no GL). |
| D237 | 5 | `apps/api/src/finance/ap-bill.service.ts:61` | Present on get (D237). |
| D238 | 3 | `apps/electron/resources/portal/_next/static/chunks/153-cb995db82cd0e3ca.js:1` | "use strict";(self.webpackChunk_N_E=self.webpackChunk_N_E\|\|[]).push([[153],{1913:(e,i,a)=>{a.d(i,{S:()=>B});let o=JSON.parse('{"Accueil":"Home","Fi... |
| D239 | 9 | `apps/electron/resources/portal/_next/static/chunks/153-cb995db82cd0e3ca.js:1` | "use strict";(self.webpackChunk_N_E=self.webpackChunk_N_E\|\|[]).push([[153],{1913:(e,i,a)=>{a.d(i,{S:()=>B});let o=JSON.parse('{"Accueil":"Home","Fi... |
| D240 | 3 | `apps/api/src/hr/sepa-pain001.ts:3` | ISO 20022 pain.001.001.03 credit transfer export (D240). |
| D241 | 2 | `apps/web/src/lib/help-guide-catalog.ts:765` | "Pas de module CRM parallèle — AUTHORITY only (D294/D241/D244).", |
| D242 | 5 | `apps/api/src/customers/customers.dto.ts:570` | D242 — ADV portal membership link. |
| D243 | 12 | `apps/api/src/finance/finance.controller.ts:592` | D243 — portal payment declarations (ADV review; no FinPayment auto-create). |
| D244 | 12 | `apps/api/src/customers/customer-360.service.ts:515` | D244 — lazy documents tab (company-scoped by denormalized customerId). |
| D245 | 8 | `apps/api/src/forge/contracts/workflow-definition.types.ts:2` | Abstract workflow contract — AUTHORITY uses automation ASSISTED (D245) today. |
| D246 | 15 | `apps/api/src/finance/finance.controller.ts:87` | FODEC / timbre / RAS / TEJ readiness (D092 + D246). |
| D247 | 9 | `apps/api/src/notifications/notifications.controller.ts:29` | AUTHORITY Centre d’activité (D247) — company inbox. |
| D248 | 3 | `apps/api/src/notifications/notifications.service.ts:60` | AUTHORITY in-app inbox (D247/D248/D252). |
| D249 | 8 | `apps/web/src/components/a/a-activity-center.tsx:78` | Notifications inbox (D247–D249). |

## D250 – D299

| ID | Occ. | Première référence | Libellé indicatif (contexte) |
|---|---:|---|---|
| D250 | 4 | `apps/api/src/finance/finance.controller.ts:734` | D236 / D250 — AP vendor bills (optional supplier master link, no GL). |
| D251 | 4 | `apps/api/src/finance/wa-webhook.util.spec.ts:94` | it('extracts inbound text messages (D251)', () => { |
| D252 | 5 | `apps/api/src/notifications/notifications.service.ts:60` | AUTHORITY in-app inbox (D247/D248/D252). |
| D253 | 2 | `apps/web/src/lib/help-guide-catalog.ts:1013` | "Pas de GPS / POD / mobile livreur (D253/D254).", |
| D254 | 7 | `apps/electron/resources/portal/_next/static/chunks/153-cb995db82cd0e3ca.js:1` | "use strict";(self.webpackChunk_N_E=self.webpackChunk_N_E\|\|[]).push([[153],{1913:(e,i,a)=>{a.d(i,{S:()=>B});let o=JSON.parse('{"Accueil":"Home","Fi... |
| D255 | 4 | `apps/api/src/fleet/fleet.service.ts:2284` | Never called automatically from createAssignment (D255). |
| D256 | 2 | `apps/api/src/modules-registry/catalog/manifests/maintenance.manifest.ts:9` | 'Maintenance AUTHORITY — assets, WO, optional fleet link, preventive ADV (D256+D258)', |
| D257 | 4 | `apps/api/src/modules-registry/catalog/manifests/fleet.manifest.ts:9` | 'Fleet AUTHORITY — vehicles, assignment, carnet (vidange/pneus/carburant), usual driver (D257)', |
| D258 | 10 | `apps/api/src/modules-registry/catalog/manifests/maintenance.manifest.ts:9` | 'Maintenance AUTHORITY — assets, WO, optional fleet link, preventive ADV (D256+D258)', |
| D259 | 4 | `apps/api/src/modules-registry/catalog/manifests/tax.manifest.ts:4` | Tax Engine (D088 + D259) — Tunisia VAT catalog + fiscal calculate. |
| D260 | 6 | `apps/api/src/customers/customers.dto.ts:594` | D260 — customer fiscal profile (classification only; rates stay in Tax Engine / Prefs). |
| D261 | 6 | `apps/api/src/products/products.dto.ts:157` | D261 — product fiscal profile (classification + default VAT; no invented rates). |
| D262 | 3 | `apps/web/src/components/fulfillment-doc-toggle.tsx:15` | D262 — title only (same finance document, AR/GL/modes unchanged). |
| D263 | 7 | `apps/api/src/tax/tax.service.ts:196` | Preview does not persist. Call freezeDocumentLines on ISSUED (D263). |
| D264 | 7 | `apps/api/src/finance/finance.dto.ts:612` | D264 — when true (default) and tax.ras Prefs VALIDATED, withhold RAS from amount. |
| D265 | 9 | `apps/api/src/tax/tax.constants.ts:18` | D265 — local TEJ draft generated (hash history; never transmitted). |
| D271 | 6 | `apps/api/src/finance/finance.dto.ts:92` | Optional when productId has default VAT or stub TVA19 (D271). |
| D272 | 50 | `apps/api/src/common/api-i18n-extra-27.ts:262` | 'Droit de timbre — seed demo STUB_UNTIL_EXPERT (D272) jusqu’au comptable.': |
| D273 | 23 | `apps/api/src/accounting/accounting.constants.ts:34` | Fournisseurs — AP liability (D273). |
| D274 | 5 | `apps/authority-x/src/device-auth.ts:4` | jar in Electron, credentials: "include"). Pairing code (D274) stays as a |
| D275 | 18 | `apps/api/src/accounting/accounting.constants.ts:112` | RAS withheld payable — empty until human (D275). |
| D276 | 29 | `apps/api/src/accounting/accounting.constants.ts:114` | VAT deductible on AP bills — empty until human (D276). |
| D277 | 3 | `apps/api/src/forge/forge.module.ts:15` | FORGE — foundation + API + metadata bridge (D277–D279). |
| D278 | 4 | `apps/web/src/lib/feature-metadata.selftest.ts:2` | FeatureMetadata selftest (D278/D279) — D294 Track A + FORGE bridge. |
| D279 | 5 | `apps/api/src/forge/forge.module.ts:15` | FORGE — foundation + API + metadata bridge (D277–D279). |
| D280 | 17 | `apps/api/src/settings/settings.constants.ts:23` | Seed / demo marker — AUTHORITY must not show these as « Validé expert » (D280). |
| D281 | 1 | `apps/api/src/suppliers/supplier-360.service.spec.ts:4` | describe('Supplier360Service (D281)', () => { |
| D282 | 8 | `apps/api/src/tax/ras-engine.service.ts:105` | RAS Engine Phase A (D282) — detect + calculate from Prefs tax.ras. |
| D283 | 11 | `apps/api/src/finance/ap-payment.service.ts:38` | D283 — TaxWithholding created when RAS applied. |
| D284 | 10 | `apps/api/src/tax/ras-engine.service.ts:574` | D284 — generate local RAS certificate from VALIDATED row. |
| D285 | 6 | `apps/api/src/tax/tax.constants.ts:20` | D285 — local TEJ pack from CERTIFICATE_READY withholdings (never transmitted). |
| D286 | 12 | `apps/api/src/finance/invoice.service.ts:112` | D286 — TaxWithholding when client RAS flag + Prefs VALIDATED on ISSUED. |
| D287 | 18 | `apps/api/src/tax/ras-engine.service.ts:691` | D287 — TEJ_PREPARED → TRANSMITTED. |
| D289 | 12 | `apps/api/src/automation/automation.service.ts:403` | D289 — Thunder outbox → ASSISTED suggest runs (idempotent per eventId+profile). |
| D290 | 43 | `apps/api/src/thunder-core/intel/intel.constants.ts:13` | D290 — order confirmed; create WO manually if production module ON. |
| D292 | 18 | `apps/api/src/employee-portal/employee-portal-preparation.service.ts:40` | La confirmation crée/prépare une feuille de production (D292) par commande : |
| D293 | 13 | `apps/api/src/analytics/analytics.service.ts:686` | D293 — live read-only aggregates. No invented CA · no ML · no KPI snapshots table. |
| D294 | 121 | `apps/api/src/forge/contracts/ui-extension.types.ts:1` | UI extension contract — rendered via AUTHORITY D294 in Phase 2+. |
| D295 | 2 | `apps/api/src/modules-registry/catalog/canonical-ids.ts:2` | Canonical ID aliases for Authority Index (D295). |
| D296 | 6 | `apps/web/src/components/a/a-lazy-slot.tsx:4` | Viewport-gated widget slot (D296) — same pattern as AWidgetHost WidgetSlot. |
| D297 | 3 | `apps/api/src/settings/configuration-plan.service.ts:139` | Build + validate + simulate a configuration plan (D297). |
| D298 | 4 | `apps/api/src/settings/configuration-plan.dto.ts:52` | D298 — persist valid plan as DRAFT for approve/apply. |
| D299 | 1 | `apps/api/src/settings/configuration-plan.service.ts:69` | D299 — CRITICAL requires two distinct human approvers. |

## D300 – D349

| ID | Occ. | Première référence | Libellé indicatif (contexte) |
|---|---:|---|---|
| D300 | 10 | `apps/api/src/settings/configuration-plan.service.ts:71` | D300 — APPLIED plan with N-1 snapshot may be rolled back. |
| D301 | 3 | `apps/api/src/modules-registry/catalog/authority-index.types.ts:35` | C16/D301 — pack axes derived from SOC-07; not a second store. |
| D302 | 2 | `apps/api/src/settings/settings.service.ts:104` | D302 — optional site from tenancy for SITE-level prefs. |
| D303 | 4 | `apps/api/src/settings/configuration-plan.dto.ts:32` | D303 — required when level=DOCUMENT (document-type code, not instance id). |
| D304 | 21 | `apps/api/src/backup/backup.constants.ts:32` | Relative root under process.cwd() for LOCAL_FS destinations (D304+). |
| D305 | 17 | `apps/api/src/backup/backup.service.ts:282` | - DATABASE → installable dump + file inventory, restorable:true (D305) |
| D306 | 15 | `apps/api/src/backup/backup-retention.scheduler.ts:33` | D306 — at the configured Tunis hour, enqueue the Thunder retention job. |
| D307 | 22 | `apps/api/src/backup/backup-restore.util.ts:57` | Apply company-scoped logical dump (D307). |
| D308 | 7 | `apps/api/src/backup/backup-auto.scheduler.ts:33` | D308 — at the configured Tunis hour, enqueue the Thunder auto-backup job. |
| D309 | 4 | `apps/api/src/backup/backup.service.ts:1405` | D309 — probe LOCAL_FS destination path; update healthStatus honestly. |
| D310 | 7 | `apps/web/src/components/shell/home-widgets-deferred.tsx:330` | Backup status — live dashboard counts when module selected (D310). |
| D313 | 24 | `apps/api/src/backup/backup-specific-folders.scheduler.ts:33` | D313 — at the configured Tunis hour, enqueue the specific-folder auto backup. |
| D314 | 22 | `apps/api/src/backup/backup.constants.ts:39` | Suggested business folder names under company sandbox (D314). |
| D315 | 20 | `apps/api/src/backup/backup-path-security.ts:384` | —— Admin allowlisted absolute sources (D315) —— |
| D316 | 5 | `apps/api/src/sales/sales-lines.util.ts:21` | Shared line math for orders + quotes (D316). discountPct clamped 0–100. |
| D317 | 4 | `apps/api/src/returns/returns.service.spec.ts:11` | describe('ReturnsService (D317)', () => { |
| D318 | 11 | `apps/api/src/sales/quote-pdf.service.ts:38` | Sales quote PDF (D318) — HTML → Chromium, mirrors invoice PDF pattern (D315). |
| D324 | 11 | `apps/web/src/lib/procurement.ts:1` | Client helpers for Procurement (`/api/v1/procurement`) — D324. |
| D325 | 4 | `apps/api/src/modules-registry/catalog/manifests/bom.manifest.ts:9` | 'Nomenclatures V0 — recettes de production (ingrédients, pertes, versions, activation) (D325)', |
| D326 | 6 | `apps/api/src/modules-registry/catalog/manifests/haccp.manifest.ts:8` | 'HACCP V0 — CCP, enregistrements, audits internes (D326)', |
| D327 | 2 | `apps/api/src/modules-registry/catalog/manifests/labels.manifest.ts:8` | 'Étiquettes V0 — templates ZPL, rendu, logs impression (D327)', |
| D328 | 17 | `apps/api/src/accounting/accounting.constants.ts:29` | Caisse — cash receipts (D328). |
| D333 | 48 | `apps/api/src/customers/customers.dto.ts:193` | D333 — livreur habituel (employé) proposé automatiquement aux commandes. |
| D334 | 20 | `apps/api/src/delivery/delivery.controller.ts:98` | D334 — file automatique du livreur connecté (employé lié au compte). |
| D336 | 34 | `apps/api/src/accounting/accounting.constants.ts:116` | FODEC collected on sales — empty until human (D336). |
| D337 | 8 | `apps/api/src/products/products.dto.ts:45` | D337 — sold by weight: goes through the weighing step of the order cycle. |
| D338 | 13 | `apps/api/src/finance/credit-note.service.ts:477` | Invoice lines keep the GROSS price + discountPct (D338): the credit |
| D339 | 21 | `apps/api/src/employee-portal/employee-portal-preparation.service.ts:39` | D339 — préparateur : sa propre feuille du jour + confirmation des quantités. |
| D340 | 2 | `apps/web/src/components/portal/portal-conversation.tsx:73` | 1-à-1 conversation with the company (D340). Used by both portals; refreshes |
| D341 | 9 | `apps/api/src/dispatch/dispatch.service.ts:122` | D341 — envoi direct d'un document (facture, GED, certificat de salubrité) |
| D342 | 28 | `apps/api/src/finance/finance.controller.ts:330` | D342 — comptabiliser (ou re-comptabiliser) une facture émise. |
| D343 | 10 | `apps/api/src/accounting/finance-gl-posting.service.ts:1157` | D343 — miroir du statut GL sur la commande liée (filtre « Comptabilisées »). |
| D349 | 8 | `apps/api/src/customers/customers.controller.ts:162` | D349 — relevé de compte : factures émises, avoirs, encaissements. |

## D350 – D399

| ID | Occ. | Première référence | Libellé indicatif (contexte) |
|---|---:|---|---|
| D354 | 10 | `apps/api/src/dispatch/dispatch.controller.ts:54` | D354 — avoir émis (PDF archivé GED lié à la facture source). |

