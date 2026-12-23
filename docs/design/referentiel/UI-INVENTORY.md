# UI Inventory — inventaire réel des surfaces

**Statut :** validé comme inventaire du code (Lot 0, vérifié par présence de fichiers le 2026-12-21) — aucune surface n'est auditée visuellement ici
**Date :** 2026-12-21
**Périmètre :** AUTHORITY legacy — `apps/web`, `apps/portal-pwa`, `apps/authority-x`, `apps/electron`
**Dépend de :** —
**Utilisé par :** [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md), [UI-IMPLEMENTATION-STATUS.md](UI-IMPLEMENTATION-STATUS.md), [UI-QUALITY-GATES.md](UI-QUALITY-GATES.md)

Méthode : comptage des `page.tsx`, composants et points d'entrée réels (commandes du 2026-12-21). Toute surface "prévue mais inexistante" n'apparaît pas : elle sera ajoutée au fil de l'eau.

## 1. Web — shell applicatif (`apps/web/src/app/(shell)`) — **97 pages**

| Module (dossier) | Pages | Routes notables |
|---|---:|---|
| Accueil | 1 | `/` |
| account | 1 | `/account` |
| accounting | 2 | `/accounting`, `/accounting/entries/[id]` |
| analytics | 1 | `/analytics` |
| audit | 1 | `/audit` |
| automation | 2 | `/automation`, `/automation/[id]` |
| backup | 1 | `/backup` |
| bom | 1 | `/bom` |
| cash | 2 | `/cash`, `/cash/decaissements` |
| costing | 1 | `/costing` |
| customers | 2 | `/customers`, `/customers/[id]` |
| delivery | 5 | `/delivery`, `/delivery/control`, `/delivery/crates`, `/delivery/preparation` |
| documents | 1 | `/documents` |
| editor | 1 | `/editor` (Éditeur graphique) |
| finance | 16 | `/finance` (+ `ap-bills`, `banking`, `credit-notes`, `instruments`, `invoices`, `payment-declarations`, `payments`, `promises` et sous-pages) |
| fleet | 4 | `/fleet`, `/fleet/[id]`, `/fleet/cards`, `/fleet/daily` |
| forge | 4 | `/forge`, `/forge/extensions`, `/forge/feature-requests`, `/forge/metadata` |
| haccp | 1 | `/haccp` |
| help | 2 | `/help`, `/help/guide` |
| hr | 3 | `/hr`, `/hr/bulletins`, `/hr/employees` |
| inventory | 4 | `/inventory`, `/inventory/articles`, `/inventory/certificat-salubrite`, `/inventory/lots` |
| labels | 1 | `/labels` |
| maintenance | 2 | `/maintenance`, `/maintenance/[id]` |
| messaging | 1 | `/messaging` |
| preview | 3 | `/preview`, `/preview/commandes`, `/preview/lots` |
| procurement | 1 | `/procurement` |
| production | 2 | `/production`, `/production/worksheets` |
| products | 2 | `/products`, `/products/[id]` |
| quality | 1 | `/quality` |
| repair | 1 | `/repair` |
| reports | 1 | `/reports` |
| sales | 8 | `/sales`, `/sales/[id]`, `/sales/cycle`, `/sales/quotes`, `/sales/returns`, `/sales/wa-inbox` et sous-pages |
| search | 1 | `/search` |
| settings | 1 | `/settings` |
| shield | 8 | `/shield`, `/shield/audit`, `/shield/health`, `/shield/keys`, `/shield/open`, `/shield/recovery`, `/shield/settings`, `/shield/vault` |
| suppliers | 2 | `/suppliers`, `/suppliers/[id]` |
| tax | 3 | `/tax`, `/tax/supplements`, `/tax/tej-center` |
| thunder | 1 | `/thunder` (Thunder Core — Command Center) |
| traceability | 1 | `/traceability` |
| users | 1 | `/users` |
| **Total** | **97** | 39 dossiers + accueil |

Contient aussi les éléments de chrome (non comptés comme pages) : header, rail, fil d'Ariane, dock d'actions, barre mobile, palette Ctrl+K, notifications, overlay X, overlays de mode GHOST/PATCH, bannière d'impression.

**Constat d'inventaire** : sur les 34 modules activables, ~21 ont une entrée de rail (les autres n'ont pas encore d'entrée de navigation — cf. `3a2f12a` / `enable-all-modules.cjs`).

## 2. Web — authentification et système (hors shell) — **4 pages**

| Route | Fichier | Note |
|---|---|---|
| `/login` | `app/login/page.tsx` + `login-client.tsx` + `components/brand/*` | **gelé** (UI-D-006) — intro de marque, boule réactive |
| `/setup/license` | `app/setup/license/page.tsx` | premier lancement / licence |
| `/invite/[token]` | `app/invite/[token]/page.tsx` | invitation |
| `/verify` | `app/verify/page.tsx` + `verify-client.tsx` | vérification |

## 3. Web — portails intégrés

| Portail | Pages | Routes |
|---|---:|---|
| Portail client/fournisseur (`app/portal`) | 22 | `/portal/login`, `/portal/forgot-password`, `/portal/preview/journey`, et `(app)` : accueil, `orders` (+new, [id]), `claims` (+new, [id]), `deliveries` (+[id]), `documents`, `messages`, `finance` (+invoices/[id], payment-declarations + new/[id]), `salubrita` (+[packDate]) |
| Portail employé (`app/employee-portal`) | 12 | `login`, `(app)` : accueil, `avances`, `bulletins` (+[id]), `caisses`, `conges`, `documents`, `equipements`, `messages`, `preparation`, `profil` |
| Composants | — | `components/portal/*` (10), `components/employee-portal/*` (1) ; plus aucun dialogue Radix importé côté PWA (`@radix-ui/react-dialog` retiré de `apps/portal-pwa/package.json` au Lot 12) |

## 4. Web — galerie de développement (`/dev/*`) — **15 pages** (hub + 14 galeries)

Hub `/dev` + `a11y`, `charts`, `dashboard`, `datatable`, `field-acl`, `forms`, `layout-gate`, `notifications`, `palette`, `primitives`, `print`, `registry`, `states`, `tokens`.
Rôle : vitrine des composants `a/*` et des états — support des gates [UI-QUALITY-GATES.md](UI-QUALITY-GATES.md). **Réservée au développement** : `app/dev/layout.tsx` renvoie `notFound()` en production (`devRoutesEnabled()` : actif seulement hors `NODE_ENV=production` ou avec `AUTHORITY_ENABLE_DEV_ROUTES=1`) → 15 routes `404` dans le build de production (comportement voulu, constaté au Lot 12).

## 5. Portail PWA (`apps/portal-pwa`)

| Surface | Fichier |
|---|---|
| Portail (catch-all) | `src/app/portal/[[...slug]]/page.tsx` |
| Portail employé (catch-all) | `src/app/employee-portal/[[...slug]]/page.tsx` |
| Accueil PWA | `src/app/page.tsx` |
| Composants | `portal-section.tsx`, `employee-section.tsx`, `locale-toggle.tsx` ; export statique (`out/`) |

## 6. Desktop Electron (`apps/electron`)

| Surface | Emplacement |
|---|---|
| Splash / écran de démarrage (étapes base, schéma, services, interface) | `src/main.js` (`loadingHtml()`), `src/splash-html.js` — **gelé** avec sa boule réactive |
| Mise à jour `.authupdate` | `src/updates.js`, `src/updates-format.js` (pas une interface graphique dédiée identifiée) |
| Accès distant | `src/remote-access.js` |

## 7. AUTHORITY X (`apps/authority-x` + overlay web)

| Surface | Emplacement |
|---|---|
| Compagnon desktop (tray, summon `Ctrl+Alt+X`, appariement d'appareil) | `apps/authority-x/src/App.tsx` (854 l.), `styles.css`, `IntentConfirmDialog.tsx`, `components/AuthorityWordmark.tsx` |
| Overlay dans le shell web (drawer prérempli) | `apps/web/src/components/shell/authority-x-overlay.tsx` (207 l.) |

## 8. Thunder Core (Command Center)

| Surface | Emplacement |
|---|---|
| Page `/thunder` | `app/(shell)/thunder/page.tsx` |
| Composants | `components/thunder/thunder-command-center.tsx`, `thunder-widgets.tsx`, `thunder-widget-body.tsx`, `widget-shell.tsx`, `thunder-health-context-menu.tsx`, `thunder-cc-layout-sync.tsx`, `thunder-cc-boot-overlay.tsx` (7 fichiers) |

**Note** : « Thunder Control » et le « Control Center » n'existent pas dans ce dépôt (0 occurrence) — projet séparé, hors périmètre (UI-D-008).

## 9. Commandes et overlays

| Élément | Emplacement | Consommateurs |
|---|---|---|
| Palette Ctrl+K | `shell/command-palette-host.tsx`, `a/a-command-palette.tsx` | 3 fichiers |
| `ADrawer` | `a/a-drawer.tsx` | 65 fichiers |
| `AContextPanel` | `a/a-context-panel.tsx` | 18 |
| `ADialog` | `a/a-dialog.tsx` | 12 |
| `AConfirmDialog` | `a/a-confirm-dialog.tsx` | 9 |
| Overlays manuels (`role="dialog"`) | `hr/page.tsx`, `login-client.tsx`, `backup-step-up-dialog.tsx`, `repair-step-up-dialog.tsx`, `pwa-install.tsx`, `authority-x-overlay.tsx`, `floating-toolbox.tsx` | 7 |
| Overlays système | `ops-mode-overlays.tsx`, `ops-mode-banner.tsx`, `forced-password-change.tsx`, `thunder-cc-boot-overlay.tsx` | — |
| Boîte de réception / notifications | `messaging-bell.tsx`, `print-bell.tsx`, `notifications-host.tsx`, `feed-icons.tsx`, `user-menu.tsx` | — |
| Impression | `components/print/*`, `a/a-print-button.tsx`, `/dev/print` | — |

## 10. Éditeurs et "Builders" (équivalents legacy)

| Terme du brief | Équivalent réel dans le dépôt |
|---|---|
| Authority Studio | Aucun équivalent nommé « Studio » — voir UI-D-008 |
| Builders | `editor` (Éditeur graphique `/editor`), `automation` (`/automation`, `/automation/[id]`), `forge` (`/forge/*`), `preview` (`/preview/*`), éditeur d'étiquettes (`labels/label-editor.tsx`), `doc-editor.css` |

## 11. Éléments futurs (blueprint, non inventoriés)

Toute nouvelle surface (module, portail, overlay) s'ajoute à cet inventaire **avant** son lot de transformation, avec sa route et ses composants.
