# Rapport de lot — Constitution d'interface v1.0 (étapes 1–10)

**Statut :** lot clos le 2026-12-26 — feuille de route post-pilote entièrement livrée (UI-D-054 à UI-D-061) ; **post-clôture 2026-12-28** : kit complété 22/22 (UI-D-062), **vague 1** — module Finance/Factures migré (UI-D-063), **vague 2** — reste du module Finance migré (UI-D-064), **vague 3** — module Ventes migré (UI-D-065), **vague 4** — module Comptabilité migré (UI-D-066), **vague 5** — module Clients migré (UI-D-067), **vague 6** — modules TVA et Fournisseurs migrés (UI-D-068), **vague 7** — modules Stock, Produits et Production migrés (UI-D-069), **vague 8** — modules RH et Flotte migrés (UI-D-070), **vague 9** — modules Documents, Forge, Automatisation, Éditeur graphique, Aperçu et Messagerie migrés (UI-D-071), **vague 10** — Pilotage, Compte, Outils et Système migrés et couverture page `(shell)` close (UI-D-072)
**Date :** 2026-12-26 (post-clôtures 2026-12-28, vagues 5–10 UI-D-067/068/069/070/071/072)
**Périmètre :** AUTHORITY legacy (`apps/web`, `apps/authority-x` embarqué, `apps/portal-pwa`, splash `apps/electron`)
**Décisions :** UI-D-051/052 (adoption + extensions), UI-D-053 (pilote), UI-D-054 à UI-D-060 (étapes 1–9), UI-D-061 (clôture), UI-D-062 (kit 3 composants, post-clôture), UI-D-063 (vague 1 Finance/Factures), UI-D-064 (vague 2 reste du module Finance), UI-D-065 (vague 3 module Ventes), UI-D-066 (vague 4 module Comptabilité), UI-D-067 (vague 5 module Clients), UI-D-068 (vague 6 modules TVA et Fournisseurs), UI-D-069 (vague 7 modules Stock, Produits et Production), UI-D-070 (vague 8 modules RH et Flotte), UI-D-071 (vague 9 modules Documents, Forge, Automatisation, Éditeur, Aperçu, Messagerie), UI-D-072 (vague 10 Pilotage, Compte, Outils et Système — clôture de la couverture page `(shell)`)
**Dépend de :** [CONSTITUTION.md](../CONSTITUTION.md), [design/tokens.css](../../../design/tokens.css), [UI-DECISIONS.md](UI-DECISIONS.md), [UI-IMPLEMENTATION-STATUS.md](UI-IMPLEMENTATION-STATUS.md)
**Mandat :** « continue tt le reste puis commit et push puis un audit complet » (propriétaire, 2026-12-26)

> Une règle documentée n'est pas une fonctionnalité implémentée. Ce rapport distingue le livré-vérifié des dettes assumées.

## 1. Cible et arbitrage

La **Constitution d'interface v1.0** (UI-D-051, pack propriétaire du 2026-12-25) remplace la direction *Premium Glass Graphite* (référentiel Lots 0–12, désormais archive) :

- **Thème clair seul en V1** (mode sombre hors V1) ;
- police **Space Grotesk** auto-hébergée (OFL 1.1, `space-grotesk-latin-var.woff2`, 22 288 o) ;
- **rayons 3 / 4 / 5 / 7 / 9 px** (badge / input / button / panel / modal) ;
- rôles couleur : **lime** action/actif/focus (jamais blanc sur lime, jamais lime en texte sur clair → graphite `--accent-contrast` ou lime-700 `--link`), **orange `--signal`** signal opérationnel, sarcelle succès, ambre warning, rouge danger, bleu info ;
- **statut = couleur + icône + libellé** ; **mouvement fonctionnel uniquement** (budget 140–200 ms, `--motion` 140 ms ease-out, 0 ms sous `prefers-reduced-motion`) ;
- interdits : dégradés, verre, lueurs, grands arrondis, animations d'entrée, hex en dur dans le chrome, titre > 21 px, texte < 12 px, majuscules décoratives ;
- extensions 2026-12-24 conservées (UI-D-052) : rail gauche repliable 238/62 px, shell bar 54 px, rail droit Actions/Widgets, dot-grid statique discret.

**Architecture pilote graduelle** : `design/tokens.css` → `apps/web/src/app/constitution.css` (généré par `scripts/sync-design-tokens.mjs`) ; pont `constitution-pilot.css` non layerisé remappe les variables héritées `--a-*` vers les tokens Constitution **uniquement sous `[data-constitution]`**, posé sur un descendant de `html` (jamais `html` lui-même, pour gagner sur l'héritage sans conflit de spécificité avec `[data-theme="light"][data-surface="glass"]`). `globals.css` legacy reste intact hors portée → bascule par écran, pas big-bang.

## 2. Étapes livrées (1–10)

| Étape | Décision | Livrable | Preuve clé |
|---|---|---|---|
| Pilote | UI-D-053 | tokens + coque `.uic-shell` + accueil + `/dev/tokens` | barre 54 px, rail 238/62, dock 272, dot-grid, h1 21 px Space Grotesk |
| 1 | UI-D-054 | kit `components/a` scopé Constitution (boutons/champs/tableau/badge/KPI/bannières/modales/onglets), `/dev/primitives` + galerie | boutons 34/29/40 rayon 5, primaire lime/texte graphite, th 34 px casse normale, modale rayon 9 sans flou |
| 2 | UI-D-055 | module pilote **Stock/Lots** modèle A (liste → détail → formulaire) | en-tête 56 / filtres 44 / table 34-36-44 / pied 51 / barre form 50 px sticky, densité réelle, pagination curseur, brouillon + Ctrl+S + garde de sortie, 24 captures |
| 3–5 | UI-D-056 | palette Ctrl+K + kit graphique + formulaires/états/accueil | palette plate rayon 9 ligne active lime/texte graphite, `ChartTone` info/signal (5 tons), bannière icône par ton, focus lime 2 px, accueil déglassé, casse normale + plancher 12 px globaux |
| 6 | UI-D-057 | `/login` + splash Electron (fin gel UI-D-006) | login scopé (champs plats rayon 4 focus lime, CTA lime/texte graphite, marque graphite dot-grid statique, animations retirées) ; splash réécrit (Space Grotesk base64, hooks `__auth*` conservés) |
| 7 | UI-D-058 | AUTHORITY X embarqué + PWA | X `html[data-embed="1"]` graphite plat lime/texte graphite rayons 7/5 plancher 12 px (15 classes) ; PWA porte `data-constitution` descendante `display:contents`, landing déglassée ; reliability X 42/42, 0 hydratation PWA |
| 8 | UI-D-059 | migration `globals.css` **bornée** + lint hex étendu | 15 tokens `--a-*` prouvés morts retirés (0 consommateur dépôt-wide), `.a-glass*` déprécié (25 consommateurs conservés), lint hex `a`+`shell`+`app`+`lib` avec exemptions documentées |
| 9 | UI-D-060 | garde anti-dérive CI | étape « Design Constitution guards » en tête du job `quality` (check-design + sync-tokens `--check` + design-lint) |
| 10 | UI-D-061 | clôture (ce rapport + statut + captures + portes rejouées) | voir §3 |

## 3. Portes de vérification rejouées à la clôture (2026-12-26)

| Porte | Commande | Résultat |
|---|---|---|
| Contrastes + hex | `python -I scripts/check-design.py` | **0 problème** (33 paires, min texte 4,99:1, min bordure 3,36:1) |
| Dérive tokens | `node scripts/sync-design-tokens.mjs --check` | **OK** (tokens synchronisés) |
| i18n | `node scripts/i18n-audit.mjs` | **Total 0** (web 536 fichiers, authority-x 18, portal-pwa 8) |
| Lint hex chrome | `node apps/web/scripts/design-lint-hex.mjs` | **OK** (0 hit, exemptions documentées) |
| Typecheck web | `npx tsc --noEmit -p apps/web/tsconfig.json` | **exit 0** |
| Fiabilité X | `node --test apps/authority-x/src/engine/reliability.test.mjs` | **42/42** (0 fail) |
| Typecheck X | `npx tsc -p apps/authority-x/tsconfig.json --noEmit` | **exit 0** |
| Build X | `npx vite build` (apps/authority-x) | **OK** (chunk > 500 kB préexistant, avertissement non bloquant) |
| Typecheck PWA | `npx tsc --noEmit` (apps/portal-pwa) | **exit 0** |

**Preuves Playwright (mode dev Turbopack, compte démo local, thème clair FR)** — consignées dans les décisions UI-D-054 à UI-D-059 : kit `/dev/primitives` + galerie (0 erreur console), Stock/Lots 1440/1024 (0 pageError, 0 hydratation), palette/charts/accueil (0 pageError, 0 hydratation), `/login` (Space Grotesk, focus lime, 0 erreur), authority-x embed (Space Grotesk appliquée au body, plancher 12 px déterministe par injection, 0 pageError), PWA (porte `DIV.contents`, 0 hydratation), smoke legacy `/` `/analytics` `/settings` (shell présent, 0 pageError, 0 hydratation, 23 console 403 = artefacts de permission shell préexistants).

## 4. Captures réelles (avant/après)

- `docs/design/captures/constitution-pilote-2026-12-25/` — **4** (coque + accueil + `/dev/tokens`, étape pilote).
- `docs/design/captures/constitution-lots-2026-12-26/` — **24** (module Stock/Lots liste/détail/formulaire, états, densités, pagination).
- `docs/design/captures/constitution-kit-2026-12-26/` — **19** : `01-charts`, `01-primitives`, `02-dialog`, `02-palette`, `03-forms`, `03-galerie-dev`, `04-states`, `05-home`, `06-home-overview`, `07-login`, `08-login-help`, `09-splash`, `10-authority-x-embed`, `11-pwa-landing`, `12-pwa-portal`, `13-home-after-step8`, `14-audit-primitives`, `15-audit-lots`, `16-activity-center`, `17-combobox-legacy`, `18-context-panel-legacy`.
- `docs/design/captures/constitution-vague1-2026-12-28/` — **4** (post-clôture, UI-D-063) : `19-vague1-invoices-liste`, `20-vague1-invoice-drawer`, `21-vague1-invoice-fiche`, `22-vague1-invoice-edit`.
- `docs/design/captures/constitution-vague2-2026-12-28/` — **10** (post-clôture, UI-D-064) : `23-vague2-finance-hub`, `24-vague2-credit-notes-liste`, `25-vague2-ap-bills-liste`, `26-vague2-payments-liste`, `27-vague2-promises-liste`, `28-vague2-instruments-liste`, `29-vague2-payment-declarations-liste`, `30-vague2-banking`, `31-vague2-finance-create-drawer`, `32-vague2-credit-notes-drawer`.
- `docs/design/captures/constitution-vague3-2026-12-28/` — **6** (post-clôture, UI-D-065) : `33-vague3-sales-liste`, `34-vague3-sales-quotes-liste`, `35-vague3-sales-returns-liste`, `36-vague3-sales-cycle`, `37-vague3-sales-wa-inbox`, `38-vague3-sales-drawer`.
- `docs/design/captures/constitution-vague4-2026-12-28/` — **5** (post-clôture, UI-D-066) : `39-vague4-accounting-plan`, `40-vague4-accounting-balance`, `41-vague4-accounting-ecritures`, `42-vague4-accounting-periodes`, `43-vague4-accounting-mapping`.

Total **72 captures** produit réelles (thème clair, FR, données démo) — aucune maquette. L'« avant » (Graphite/Geist, verre, animations d'entrée) est documenté par les rapports Lots 1–12 et leurs captures `referentiel/lot-*`.

## 5. Réserves et dettes assumées (honnêtes)

1. **Migration complète des pages legacy `(shell)` non faite** : architecture pilote graduelle par écran. 25 consommateurs `.a-glass*` conservés (dépréciés, neutralisés sous `[data-constitution]`), hors chrome Constitution. La conformité mesurée porte sur le kit, le module pilote, les surfaces centralisées et les écrans scopés — pas un restyle page par page des 96 pages métier. **Précision d'audit (2026-12-26), soldée le 2026-12-28 (UI-D-062)** : le kit `a/*` était scopé par composant sur **19 composants** (boutons/champs/tableau/badge/KPI/bannières/modales/onglets/états/pagination/screen-header/dev-page) ; **3 composants ne portaient pas de portée propre** — `ACombobox`, `AContextPanel`, `AActivityCenter` — et dépendaient de la portée ancêtre (legacy dans les pages non migrées `cash`, `delivery`, `finance`, détails `[id]`). **UI-D-062** leur pose une portée propre (`data-constitution` sur la racine combobox, l'`aside` du panneau de contexte et la ligne `<article>` de notification) et neutralise l'animation d'entrée des notifications fraîches (`[data-constitution] :is(.a-notif-enter, .a-notif-enter-p0) { animation: none }`) → **kit 22/22 conforme**, y compris dans les pages legacy. Vérifié au rendu : listbox rayon 7 px / blur 0 px / 0 uppercase / 0 < 12 px ; panneau `aside.a-card` rayon 7 px, titre « Synthèse » casse normale 13 px ; lignes de notification rayon 7 px, `animationName: none`, méta 12 px casse normale (détail §8). Le kicker `AScreenHeader` (`uppercase` + `--a-title-blue` hérités) est neutralisé sous portée par la règle dédiée `[data-constitution] .a-screen-kicker` (casse normale, 12 px, `--text-secondary`) et `--a-title-blue` remappé sur `--text-primary`.
2. **Primitives `--g-*` orphanisées** par le retrait des 15 tokens morts laissées en place (archive Graphite couche 1, retrait hors périmètre).
3. **Companion AUTHORITY X autonome sombre non repris** : la Constitution ne s'applique qu'au périmètre embarqué ERP (`html[data-embed="1"]`), clair seul V1. `App.tsx` (imports/libellés) non modifié — harnais de fiabilité intact.
4. **Preuves en mode dev (Turbopack)** sauf builds X/PWA ; pas de campagne de balayage production 138 routes rejouée sur ce lot (le balayage Lot 12 reste la référence production de la direction précédente).
5. **Module Stock/Lots** : états 500/403 simulés par harness ; historique mouvements sans acteur (« qui » impossible en l'état de l'API) ; `fetchLot` scan curseur borné (pas de `GET /inventory/lots/:id`) ; garde de sortie couvre Annuler/Retour + beforeunload, pas la navigation shell ; `POST /inventory/lots` code existant + `initialQty` non nul fusionne (201) au lieu de 409 — comportement API noté, hors périmètre UI.
6. **Splash** : police embarquée depuis le chemin dev ; en paquet installé, repli `system-ui` gracieux si le woff2 n'est pas copié dans `resources/web` ; `main.js` (churn) non modifié, contrat de hooks inchangé ; non capturé en conditions Electron réelles (data URI Playwright, même HTML).
7. **CI distante — constatée verte le 2026-12-26** : run `51951673421` sur `main` (commit `b940579`, `headSha` vérifié égal à HEAD) — **3 jobs success** : `quality` (dont l'étape **« Design Constitution guards (anti-drift) » success**, `Lint` success, `Authority X typecheck, reliability tests and build` success, `Web selftests` success, `Build` success, `E2E smoke` success), `E2E full suite (authority_e2e)` **success**, `Web E2E (Playwright)` **success**. Les échecs API préexistants du Lot 12 (`quality` lint `apps/api` prettier, `E2E` `license.e2e-spec.ts`) sont **résolus en amont** (commits `5d2bfff` lint API + seed licence, `263941a` garde-fous X) — premier run CI entièrement vert depuis le Lot 12. Vérifié via `gh run view --json conclusion,headSha` (règle `feedback-remote-ci-check`).

## 6. Fichiers churn exclus du commit

Laissés non stagés à l'état préexistant (règle propriétaire) : `apps/electron/src/main.js`, `apps/portal-pwa/public/icons/icon-192.png` / `icon-512.png` / `icon-maskable-512.png`, `apps/web/src/components/brand/brand-login-frame.tsx`.

## 7. Suite

Commit `b940579` poussé sur `origin/main` (`472dcd3..b940579`), **CI distante verte** (run `51951673421`, 3 jobs success, garde Constitution incluse). **Audit complet** réalisé le 2026-12-26 : périmètre du commit 100 % legacy (aucun `authority-pro`/Control Center), tokens Constitution conformes (rayons 3/4/5/7/9, Space Grotesk, fs 21/15/13/12,5/12, `--accent-contrast` graphite, `--link` lime-700, `--signal` orange, `--motion` 140 ms→0), pilote sans dégradé hors dot-grid statique / sans verre (blur 0) / sans uppercase / sans rayon > 9 / scopé descendant de `html` (jamais `html`), lint hex 0 hit, i18n Total 0, tsc web/X/PWA 0, reliability X 42/42. Finding d'audit consigné : kit scopé sur 19 composants, 3 sans portée propre (`ACombobox`/`AContextPanel`/`AActivityCenter`) = dette de migration graduelle (réserve 1). **Défaut trouvé et corrigé pendant l'audit** : le badge de marque shell `.a-brand-badge` (« Desktop »/« Beta », `company-brand-plate.tsx`) rendait sous portée Constitution une pilule `border-radius:999px` en `7px` majuscules (`letter-spacing:0.1em`) — triple interdit Constitution (rayons, plancher 12 px, casse normale). Correctif : règle scopée `[data-constitution] .a-brand-badge` dans `constitution-pilot.css` (rayon `--r-badge` 3 px, `--fs-meta` 12 px, casse normale, `letter-spacing:0`, bordure `--border-subtle`, texte `--text-secondary`). **Vérifié au rendu** (Playwright `/inventory/lots` 1440 clair FR) : badge 12 px / rayon 3 px / `text-transform:none` / texte rgb(74,82,93), **0 élément uppercase, 0 élément < 12 px sous portée, 0 pageError** ; portes rejouées vertes (check-design 0, sync OK, design-lint OK). Churn exclu du commit (5 fichiers).

## 8. Post-clôture — kit complété 22/22 (2026-12-28, UI-D-062)

Suite au choix propriétaire « Finir le kit (3 composants) », le finding de l'audit est soldé :

- **Code** : `data-constitution=""` ajouté à la racine d'`ACombobox` (`apps/web/src/components/a/a-combobox.tsx`), à l'`<aside>` d'`AContextPanel` (`a-context-panel.tsx`) et à la ligne `<article>` d'`AActivityCenter` (`a-activity-center.tsx`) ; règle pilote `[data-constitution] .a-notif-enter, [data-constitution] .a-notif-enter-p0 { animation: none }` dans `constitution-pilot.css` (aucune animation d'entrée, Constitution).
- **Portes** : `check-design.py` **0 problème** (33 paires) · `sync-design-tokens --check` **OK** · `design-lint-hex` **OK** (0 hit) · `tsc` web **exit 0**.
- **Preuves Playwright au rendu** (dev Turbopack, clair FR, compte démo) :
  - `/dev/notifications` (API sync simulée par harness pour des lignes réelles) : tiroir ouvert, 2 lignes rendues — `article[data-constitution]` ×2, rayon 7 px, `backdrop-filter: none`, méta `text-transform: none` / 12 px, `animationName: none` sur les lignes, **0 uppercase, 0 < 12 px, 0 pageError, 0 hydratation**.
  - `/finance/invoices` tiroir « Nouvelle facture » (page legacy non migrée) : racine combobox scopée, listbox ouverte — rayon 7 px, `backdrop-filter: blur(0px) saturate(1)`, fond blanc, bordure subtle, 2 options, 0 uppercase, 0 < 12 px.
  - `/finance/invoices/[id]` (page legacy non migrée) : `aside.a-card[data-constitution]` — rayon 7 px, fond blanc, titre « Synthèse » casse normale 13 px / letter-spacing normal, 0 uppercase, 0 < 12 px ; 9 erreurs console 403 = artefacts de permission shell préexistants, 0 pageError, 0 hydratation.
- **Captures** : `16-activity-center.png`, `17-combobox-legacy.png`, `18-context-panel-legacy.png` (dossier `constitution-kit-2026-12-26`, 19 fichiers ; 47 captures réelles au total).
- **Réserve** : preuves en mode dev ; la migration visuelle complète des pages legacy `(shell)` reste hors périmètre (le kit est conforme partout, les pages environnantes gardent Graphite jusqu'à leur migration).

## 9. Post-clôture — vague 1 : module Finance/Factures (2026-12-28, UI-D-063)

Suite au choix propriétaire « Vague 1 : Finance/Factures », le premier module métier legacy passe en Constitution par **portée page** (motif du module pilote Stock/Lots, UI-D-055) :

- **Code** : `data-constitution=""` sur la racine de la page liste (`apps/web/src/app/(shell)/finance/invoices/page.tsx`) et de la fiche (`apps/web/src/app/(shell)/finance/invoices/[id]/page.tsx`) — `div[data-constitution].flex.min-h-full.flex-col` enveloppant `AScreenHeader`, `APageBody`, le tiroir « Nouvelle facture », les dialogues et la confirmation ; règle pilote `[data-constitution] [role="switch"].rounded-full, [data-constitution] [role="switch"] > span.rounded-full { border-radius: var(--r-modal) }` dans `constitution-pilot.css` (plafond 9 px pour `ASwitch`, rendu pilule inchangé). Aucun composant métier réécrit.
- **Portes** : `check-design.py` **0 problème** (33 paires) · `sync-design-tokens --check` **OK** · `design-lint-hex` **OK** (0 hit) · `i18n-audit` **Total 0** · `tsc` web **exit 0**.
- **Preuves Playwright au rendu** (dev Turbopack 1440×900, clair FR, compte démo, cookies `authority_business_session` + `authority_company_id`) :
  - **Liste `/finance/invoices`** : 247 éléments sous portée, h1 21 px Space Grotesk, `th` 12 px casse normale, 4 lignes factures rendues — 0 uppercase, 0 < 12 px, 0 rayon > 9, 0 blur, 0 dégradé.
  - **Tiroir « Nouvelle facture »** (`role=dialog`, sous portée) : 0 uppercase, 0 < 12 px, 0 rayon > 9, 0 blur, 0 dégradé — après la règle `ASwitch` (2 hits `rounded-full` piste/curseur ramenés à 9 px, rendu inchangé).
  - **Fiche `/finance/invoices/[id]`** : 142 éléments, h1 21 px, 0/0/0/0/0.
  - **Fiche mode « Modifier »** : 150 éléments, 9 champs visibles, 0/0/0/0/0.
  - 0 pageError, 0 hydratation ; 6 erreurs console 403 = artefacts de permission shell préexistants (`/api/v1/forge/metadata/bridge`, `/api/v1/print/print-jobs/pending-count`, hors périmètre Factures).
- **Captures** : `19-vague1-invoices-liste.png`, `20-vague1-invoice-drawer.png`, `21-vague1-invoice-fiche.png`, `22-vague1-invoice-edit.png` (dossier `constitution-vague1-2026-12-28`, 4 fichiers ; 51 captures réelles au total).
- **Réserve** : preuves en mode dev ; le reste du module Finance (avoirs, crédits, instruments, déclarations) et les autres pages legacy restent à migrer vague par vague.

## 10. Post-clôture — vague 2 : reste du module Finance (2026-12-28, UI-D-064)

Dans la continuité de la vague 1, le module Finance est clos par portée page sur les 14 pages restantes :

- **Code** : `data-constitution=""` sur la racine du retour principal (`div[data-constitution].flex.min-h-full.flex-col` à la place du fragment `<>…</>`) de `/finance` (hub Créances), `/finance/credit-notes` + `[id]`, `/finance/ap-bills` + `[id]`, `/finance/payments` + `[id]`, `/finance/promises` + `[id]`, `/finance/instruments` + `[id]`, `/finance/payment-declarations` + `[id]`, `/finance/banking` ; règle pilote `[data-constitution] .rounded-full:is(.h-2.w-2, .size-1\.5, .size-2, .h-1\.5.w-1\.5) { border-radius: var(--r-modal) }` dans `constitution-pilot.css` (puces décoratives carrées ≤ 18 px plafonnées à 9 px, rendu cercle inchangé). Aucun composant métier réécrit.
- **Portes** : `check-design.py` **0 problème** (33 paires) · `sync-design-tokens --check` **OK** · `design-lint-hex` **OK** (0 hit) · `i18n-audit` **Total 0** · `tsc` web **exit 0**.
- **Preuves Playwright au rendu** (dev Turbopack 1440×900, clair FR, compte démo, cookies session + société) :
  - **Hub `/finance`** : 304 éléments, 16 lignes, h1 21 px — 0 uppercase, 0 < 12 px, 0 rayon > 9, 0 blur, 0 dégradé (4 puces `h-2 w-2 rounded-full` du donut ramenées à 0 par la règle).
  - **7 pages listes** (`credit-notes`, `ap-bills`, `payments`, `promises`, `instruments`, `payment-declarations`, `banking`) : 46 à 64 éléments, h1 21 px — 0/0/0/0/0 chacune.
  - **5 tiroirs de création** (`role=dialog` scopés) : hub « Nouvelle créance » (4 champs), « Nouvel avoir » (4), « Nouvelle facture fournisseur » (8), « Nouveau paiement » (5), « Nouveau compte bancaire » (5) — 0/0/0/0/0 chacun.
  - 0 pageError, 0 hydratation ; 403 console = artefacts préexistants (`/api/v1/forge/metadata/bridge`, `/api/v1/print/print-jobs/pending-count` shell ; `/api/v1/analytics/finance` compte démo → bloc Pilotage du hub en données de démonstration).
- **Captures** : `23-vague2-finance-hub.png` à `30-vague2-banking.png` + `31-vague2-finance-create-drawer.png`, `32-vague2-credit-notes-drawer.png` (dossier `constitution-vague2-2026-12-28`, 10 fichiers ; 61 captures réelles au total).
- **Réserve** : preuves en mode dev ; listes quasi vides sur données démo (0 ligne sauf `/finance/promises` 1 ligne) → fiches `[id]` non atteignables par lien et non auditées au rendu (seuls leurs retours statiques sont scopés) ; dégradés SVG des aires du kit graphique (UI-D-056) inchangés.

## 11. Post-clôture — vague 3 : module Ventes (2026-12-28, UI-D-065)

Troisième vague de la migration des modules métier : le module **Ventes** passe en Constitution par portée page, sans réécriture métier :

- **Code** : `data-constitution=""` sur la racine du retour principal (`div[data-constitution].flex.min-h-full.flex-col` à la place du fragment `<>…</>`) des 8 pages — `/sales` (commandes), `/sales/[id]`, `/sales/quotes` + `[id]`, `/sales/returns` + `[id]`, `/sales/cycle`, `/sales/wa-inbox`. **Aucune règle pilote ajoutée** : la portée seule suffit (0 violation mesurée).
- **Portes** : `check-design.py` **0 problème** (33 paires) · `sync-design-tokens --check` **OK** · `design-lint-hex` **OK** (0 hit) · `i18n-audit` **Total 0** · `tsc` web **exit 0**.
- **Preuves Playwright au rendu** (dev Turbopack 1440×900, clair FR, compte démo, cookies session + société, attente fin du squelette de chargement) :
  - **`/sales`** (332 éléments après chargement, h1 21 px, 14 lignes = table de données du graphique de démonstration, **0 commande réelle**), **`/sales/quotes`** (43), **`/sales/returns`** (43), **`/sales/cycle`** (29), **`/sales/wa-inbox`** (31) — **0 uppercase, 0 < 12 px, 0 rayon > 9, 0 blur, 0 dégradé** partout.
  - **3 tiroirs de création** (`role=dialog` scopés) : « Prise de commande » (9 champs), « Nouveau devis » (8), « Nouveau retour » (2) — 0/0/0/0/0 chacun.
  - 0 pageError, 0 hydratation ; 403 console = artefacts préexistants (`/api/v1/forge/metadata/bridge` 8, `/api/v1/print/print-jobs/pending-count` 8 ; `/api/v1/analytics/sales` 2 → bloc Pilotage de `/sales` en données de démonstration ; `/api/v1/production/worksheets` 1 → bandeau « Accès refusé HTTP 403 » sur `/sales/cycle`, module hors licence démo).
- **Captures** : `33-vague3-sales-liste.png` à `38-vague3-sales-drawer.png` (dossier `constitution-vague3-2026-12-28`, 6 fichiers ; 67 captures réelles au total).
- **Réserve** : preuves en mode dev ; commandes, devis et retours absents sur données démo (0 ligne hors table du graphique) → fiches `[id]` non atteignables par lien et non auditées au rendu (seuls leurs retours statiques sont scopés) ; `/sales/cycle` en 403 licence → seule l'en-tête scopée est auditée ; dégradés SVG des aires du kit graphique (UI-D-056) inchangés.

## 12. Post-clôture — vague 4 : module Comptabilité (2026-12-28, UI-D-066)

Quatrième vague de la migration des modules métier : le module **Comptabilité** passe en Constitution par portée page :

- **Code** : `data-constitution=""` sur la racine du retour principal (`div[data-constitution].flex.min-h-full.flex-col` à la place du fragment `<>…</>`) de `/accounting` (Grand livre : onglets Plan comptable, Balance, Écritures, Périodes, Mapping GL) et `/accounting/entries/[id]` (fiche écriture) ; règle pilote `[data-constitution] :is(.a-chart-bar, .h-2.rounded-full) { border-radius: var(--r-modal) }` dans `constitution-pilot.css` (pistes et barres de progression fines plafonnées à 9 px, rendu pilule inchangé) — neutralise les 8 hits `9999px` des barres « Volume par journal ». Aucun composant métier réécrit.
- **Portes** : `check-design.py` **0 problème** (33 paires) · `sync-design-tokens --check` **OK** · `design-lint-hex` **OK** (0 hit) · `i18n-audit` **Total 0** · `tsc` web **exit 0**.
- **Preuves Playwright au rendu** (dev Turbopack 1440×900, clair FR, compte démo, cookies session + société, attente fin du squelette) :
  - **Plan comptable** : 310 éléments, 20 lignes, h1 21 px — 0 uppercase, 0 < 12 px, **0 rayon > 9** (après règle des barres), 0 blur, 0 dégradé.
  - **Balance** (286 éléments, 14 lignes), **Écritures** (300, 14 lignes, 0 écriture réelle), **Périodes** (421, 27 lignes : exercice 2026 + 12 périodes), **Mapping GL** (364, 12 champs) — 0/0/0/0/0 chacun.
  - Bloc Pilotage « Démo » (données de démonstration, préexistant) ; 0 pageError, 0 hydratation ; 2 console 403 = artefacts préexistants (`forge/metadata/bridge`, `print/print-jobs/pending-count`).
- **Captures** : `39-vague4-accounting-plan.png` à `43-vague4-accounting-mapping.png` (dossier `constitution-vague4-2026-12-28`, 5 fichiers ; 72 captures réelles au total), prises onglet affiché (défilement sur la barre d'onglets).
- **Réserve** : preuves en mode dev ; aucune écriture sur données démo (onglet Écritures vide) → fiche `/accounting/entries/[id]` non atteignable par lien et non auditée au rendu (seul son retour statique est scopé) ; dégradés SVG des aires du kit graphique (UI-D-056) inchangés.

## 13. Post-clôture — vague 5 : module Clients (2026-12-28, UI-D-067)

Cinquième vague de la migration des modules métier : le module **Clients** passe en Constitution par portée page :

- **Code** : `data-constitution=""` sur la racine du retour principal (`div[data-constitution].flex.min-h-full.flex-col` à la place du fragment `<>…</>`) de `/customers` (`apps/web/src/app/(shell)/customers/page.tsx`, liste + tiroir « Nouveau client ») et `/customers/[id]` (`.../[id]/page.tsx`, fiche 360 : en-tête, onglets Synthèse / Historique / Documents / Communication, tiroir « Éditer client »). Les 11 sous-composants `customer-*.tsx` (~3450 lignes) héritent de la portée page sans modification. **Aucune règle pilote ajoutée** (0 violation après portée) ; aucun composant métier réécrit.
- **Portes** : `check-design.py` **0 problème** (33 paires) · `sync-design-tokens --check` **OK** · `design-lint-hex` **OK** (0 hit) · `i18n-audit` **Total 0** · `tsc` web **exit 0**.
- **Preuves Playwright au rendu** (dev Turbopack 1440×900, clair FR, compte démo, cookies session + société, attente fin du squelette) :
  - **Liste `/customers`** : 300 éléments, 16 lignes, h1 21 px, 1 champ de recherche, 11 boutons — 0 uppercase, 0 < 12 px, 0 rayon > 9, 0 blur, 0 dégradé.
  - **Tiroir « Nouveau client »** : 124 éléments, 16 champs, dialog scopé — 0/0/0/0/0.
  - **Fiche `/customers/[id]` (`PORTAL-DEMO — Portal Demo`)** : Synthèse 421 éléments / 9 lignes / 12 champs ; Historique 234 / 4 ; Documents 139 / 1 ; Communication 140 / 0 — 0/0/0/0/0 chacun.
  - **Tiroir « Éditer client »** : 138 éléments, 21 champs, dialog scopé — 0/0/0/0/0.
  - Bloc Pilotage « Démo » (données de démonstration, préexistant) ; 0 pageError, 0 hydratation ; 4 console 403 = artefacts préexistants (`forge/metadata/bridge`, `print/print-jobs/pending-count`, 2 pages).
- **Captures** : `44-vague5-customers-liste.png` à `50-vague5-customers-fiche-editer.png` (dossier `constitution-vague5-2026-12-29`, 7 fichiers ; 79 captures réelles au total).
- **Réserve** : preuves en mode dev ; la fiche `[id]` a été auditée sur `PORTAL-DEMO` (seule fiche liée depuis la liste démo, 2 clients au total) ; dégradés SVG des aires du kit graphique (UI-D-056) inchangés ; libellés de sévérité legacy « high / medium / low » du bloc « Action requise » laissés tels quels (contenu métier préexistant, hors portée de la vague).
## 14. Post-clôture — vague 6 : modules TVA et Fournisseurs (2026-12-28, UI-D-068)

Sixième vague de la migration des modules métier : les modules **TVA** et **Fournisseurs** passent en Constitution par portée page :

- **Code** : `data-constitution=""` sur la racine des retours principaux (`div[data-constitution].flex.min-h-full.flex-col` à la place du fragment `<>…</>`) de `/tax`, `/tax/supplements` (y compris les branches chargement / interdit / erreur), `/tax/tej-center`, `/suppliers` et `/suppliers/[id]` (branches chargement / interdit / erreur incluses). **Aucune règle pilote ajoutée** pour ce lot ; aucun composant métier réécrit.
- **Portes** : `check-design.py` **0 problème** (33 paires) · `sync-design-tokens --check` **OK** · `design-lint-hex` **OK** (0 hit) · `i18n-audit` **Total 0** · `tsc` web **exit 0**.
- **Preuves Playwright au rendu** (dev Turbopack 1440×900, clair FR, compte démo, cookies session + société, attente fin du squelette) :
  - **`/tax`** (Fiscalité Tunisie) : 413 éléments, 25 lignes, 1 champ, 6 boutons, h1 21 px — 0 uppercase, 0 < 12 px, 0 rayon > 9, 0 blur, 0 dégradé.
  - **`/tax/supplements`** : 20 éléments, 0 ligne, 2 boutons — 0/0/0/0/0.
  - **`/tax/tej-center`** : 103 éléments, 0 ligne, 1 champ, 13 boutons — 0/0/0/0/0.
  - **`/suppliers`** : 259 éléments, 14 lignes (table Pilotage démo), 1 champ, 10 boutons — 0/0/0/0/0.
  - Bloc Pilotage « Démo » (données de démonstration, préexistant) ; 0 pageError, 0 hydratation ; 8 console 403 = artefacts préexistants (`/api/v1/forge/metadata/bridge`, `/api/v1/print/print-jobs/pending-count`, 4 pages).
- **Captures** : `51-vague6-tax-liste.png` à `54-vague6-suppliers-liste.png` (dossier `constitution-vague6-2026-12-29`, 4 fichiers ; 83 captures réelles au total).
- **Réserve** : preuves en mode dev ; 0 fournisseur sur données démo → fiche `/suppliers/[id]` non atteignable par lien et non auditée au rendu (seuls ses retours statiques et ses branches chargement/interdit/erreur sont scopés) ; dégradés SVG des aires du kit graphique (UI-D-056) inchangés.

## 15. Post-clôture — vague 7 : Stock, Produits et Production (2026-12-28, UI-D-069)

Septième vague de la migration des modules métier : **Stock**, **Produits** et **Production** passent en Constitution par portée page :

- **Code** : `data-constitution=""` sur la racine des retours principaux de `/inventory`, `/inventory/certificat-salubrite`, `/products`, `/products/[id]`, `/production` et `/production/worksheets` ; règle pilote ajoutée dans `constitution-pilot.css` : `[data-constitution] :is(.rounded-full, .rounded-xl, .rounded-2xl, .rounded-3xl, .rounded-\[10px\]) { border-radius: var(--r-modal) }` — plafonne à 9 px (`--r-modal`) tout rayon legacy supérieur (pilules, avatars, badges, visuels décoratifs, `rounded-[10px]`) ; neutralise les 5 hits `10px` des boutons d'export du certificat de salubrité (`h-10 flex-1 min-w-[7.5rem]`) et sert de socle scopé aux vagues suivantes (Compte, Réparation, Rapports, Thunder). Aucun composant métier réécrit.
- **Portes** : `check-design.py` **0 problème** (33 paires) · `sync-design-tokens --check` **OK** · `design-lint-hex` **OK** (0 hit) · `i18n-audit` **Total 0** · `tsc` web **exit 0**.
- **Preuves Playwright au rendu** (dev Turbopack 1440×900, clair FR, compte démo, cookies session + société, attente fin du squelette) :
  - **`/inventory`** : 312 éléments, 17 lignes, 1 champ, 12 boutons, h1 21 px — 0 uppercase, 0 < 12 px, 0 rayon > 9, 0 blur, 0 dégradé.
  - **`/inventory/certificat-salubrite`** : 103 éléments, 3 lignes, 1 champ, 8 boutons — 0/0/0/0/0 (5 hits rayon 10 px avant règle pilote).
  - **`/products`** : 309 éléments, 17 lignes, 1 champ, 11 boutons — 0/0/0/0/0.
  - **`/products/[id]`** (fiche produit réelle `GRUY-AFF`) : 177 éléments, 18 champs, 7 boutons — 0/0/0/0/0.
  - **`/production`** : 258 éléments, 14 lignes, 1 champ, 5 boutons — 0/0/0/0/0.
  - **`/production/worksheets`** : 30 éléments, 0 ligne, 1 champ, 5 boutons — 0/0/0/0/0.
  - Bloc Pilotage « Démo » (préexistant) ; 0 pageError, 0 hydratation ; 16 console 403 = artefacts préexistants (`forge/metadata/bridge` 6, `print/print-jobs/pending-count` 6, `analytics/inventory` 1 → Pilotage démo, `print/templates` 2 → modèles d'impression du certificat, `production/work-orders` 1 et `production/worksheets` 1 → module hors licence démo).
- **Captures** : `55-vague7-inventory-liste.png` à `60-vague7-production-worksheets.png` (dossier `constitution-vague7-2026-12-29`, 6 fichiers ; 89 captures réelles au total).
- **Réserve** : preuves en mode dev ; production en 403 licence (`MOD.DISABLED`) → en-têtes et états scopés seuls audités ; dégradés SVG des aires du kit graphique (UI-D-056) inchangés.

## 16. Post-clôture — vague 8 : modules RH et Flotte (2026-12-28, UI-D-070)

Huitième vague de la migration des modules métier : **Ressources humaines** et **Flotte** passent en Constitution par portée page :

- **Code** : `data-constitution=""` sur la racine des retours principaux de `/hr`, `/hr/employees/[id]`, `/hr/bulletins/[id]`, `/fleet`, `/fleet/[id]`, `/fleet/cards` et `/fleet/daily`. **Aucune nouvelle règle pilote** (la règle de plafond de rayon de la vague 7 s'applique) ; aucun composant métier réécrit.
- **Portes** : `check-design.py` **0 problème** (33 paires) · `sync-design-tokens --check` **OK** · `design-lint-hex` **OK** (0 hit) · `i18n-audit` **Total 0** · `tsc` web **exit 0**.
- **Preuves Playwright au rendu** (dev Turbopack 1440×900, clair FR, compte démo, cookies session + société, attente fin du squelette) :
  - **`/hr`** : 281 éléments, 14 lignes (table Pilotage démo), 11 boutons, h1 21 px — 0 uppercase, 0 < 12 px, 0 rayon > 9, 0 blur, 0 dégradé.
  - **`/hr/employees/[id]`** (UUID nul, état « Accès refusé » module hors licence) : 41 éléments — 0/0/0/0/0.
  - **`/hr/bulletins/[id]`** (UUID nul, état « Accès refusé ») : 23 éléments — 0/0/0/0/0.
  - **`/fleet`** : 267 éléments, 14 lignes (table Pilotage démo), 1 champ, 12 boutons — 0/0/0/0/0.
  - **`/fleet/cards`** : 21 éléments, 1 bouton — 0/0/0/0/0.
  - **`/fleet/daily`** : 53 éléments, 3 champs, 2 boutons — 0/0/0/0/0.
  - **`/fleet/[id]`** (UUID nul, état « Accès refusé ») : 23 éléments — 0/0/0/0/0.
  - Bloc Pilotage « Démo » (préexistant) ; 0 pageError, 0 hydratation ; 38 console 403 = artefacts préexistants (`forge/metadata/bridge` 7, `print/print-jobs/pending-count` 7, 24 appels `hr/*`, `fleet/*`, `maintenance/assets`, `analytics/fuel` en `MOD.DISABLED` licence démo).
- **Captures** : `61-vague8-hr-liste.png` à `64-vague8-fleet-daily.png` (dossier `constitution-vague8-2026-12-29`, 4 fichiers ; 93 captures réelles au total).
- **Réserve** : preuves en mode dev ; RH et Flotte hors licence démo (`MOD.DISABLED`) → listes et fiches auditées sur en-têtes et états « Accès refusé » ; fiches `[id]` visitées avec UUID nul faute de données démo ; dégradés SVG des aires du kit graphique (UI-D-056) inchangés.

## 17. Post-clôture — vague 9 : Documents, Forge, Automatisation, Éditeur, Aperçu et Messagerie (2026-12-28, UI-D-071)

Neuvième vague de la migration des modules métier : **Documents**, **Forge**, **Automatisation**, **Éditeur graphique**, **Aperçu** et **Messagerie** passent en Constitution par portée page :

- **Code** : `data-constitution=""` sur la racine des retours principaux de `/documents`, `/forge`, `/forge/extensions`, `/automation`, `/automation/[id]`, `/editor`, `/preview`, `/preview/commandes` et `/messaging` (branche « permission requise » incluse). **Aucune nouvelle règle pilote** ; aucun composant métier réécrit.
- **Portes** : `check-design.py` **0 problème** (33 paires) · `sync-design-tokens --check` **OK** · `design-lint-hex` **OK** (0 hit) · `i18n-audit` **Total 0** · `tsc` web **exit 0**.
- **Preuves Playwright au rendu** (dev Turbopack 1440×900, clair FR, compte démo, cookies session + société, attente fin du squelette) :
  - **`/documents`** : 316 éléments, 15 lignes, 5 champs, 15 boutons, h1 21 px — 0 uppercase, 0 < 12 px, 0 rayon > 9, 0 blur, 0 dégradé.
  - **`/forge`** : 250 éléments, 14 lignes (table Pilotage démo), 2 boutons — 0/0/0/0/0.
  - **`/forge/extensions`** : 35 éléments, 6 boutons — 0/0/0/0/0.
  - **`/automation`** : 252 éléments, 14 lignes (table Pilotage démo), 1 champ, 5 boutons — 0/0/0/0/0.
  - **`/automation/[id]`** (UUID nul, état « Accès refusé ») : 27 éléments, 1 bouton — 0/0/0/0/0.
  - **`/editor`** : 15 éléments, 1 bouton — 0/0/0/0/0.
  - **`/preview`** : 30 éléments — 0/0/0/0/0.
  - **`/preview/commandes`** : 85 éléments, 6 lignes, 1 bouton — 0/0/0/0/0.
  - **`/messaging`** : 43 éléments, 1 champ, 4 boutons — 0/0/0/0/0.
  - Bloc Pilotage « Démo » (préexistant) ; 0 pageError, 0 hydratation ; 26 console/HTTP = artefacts préexistants (`forge/metadata/bridge` 9, `print/print-jobs/pending-count` 9, `forge/overview` 1, `forge/extensions` 1 et `automation/*` 4 en `MOD.DISABLED` licence démo, `404 /api/v1/doc-templates` 1).
- **Captures** : `65-vague9-documents.png` à `72-vague9-messaging.png` (dossier `constitution-vague9-2026-12-29`, 8 fichiers ; 101 captures réelles au total).
- **Réserve** : preuves en mode dev ; Forge et Automatisation hors licence démo (`MOD.DISABLED`) → listes auditées sur en-têtes et états 403, fiche `/automation/[id]` visitée avec UUID nul ; dégradés SVG des aires du kit graphique (UI-D-056) inchangés.

## 18. Post-clôture — vague 10 : Pilotage, Compte, Outils et Système — clôture de la migration `(shell)` (2026-12-28, UI-D-072)

Dernière vague de la migration des modules métier : **Pilotage**, **Compte**, **Outils** et **Système** passent en Constitution par portée page, et les 28 pages restantes des routes masquées ou hors registre démo sont scopées en source :

- **Code** : `data-constitution=""` sur la racine du retour principal de `/settings`, `/account`, `/users`, `/help`, `/help/guide`, `/search`, `/reports`, `/repair`, `/thunder`, `/shield/open`, et des 28 pages `/analytics`, `/audit`, `/backup`, `/bom`, `/cash`, `/cash/decaissements`, `/costing`, `/delivery`, `/delivery/control`, `/delivery/crates`, `/delivery/crates/[employeeId]`, `/delivery/preparation`, `/forge/feature-requests`, `/forge/metadata`, `/haccp`, `/labels`, `/maintenance`, `/maintenance/[id]`, `/procurement`, `/quality`, `/shield`, `/shield/audit`, `/shield/health`, `/shield/keys`, `/shield/recovery`, `/shield/settings`, `/shield/vault`, `/traceability`. **Aucune nouvelle règle pilote** : le plafond de rayon de la vague 7 (UI-D-069) neutralise les arrondis résiduels mesurés avant règle (`/account` 31, `/repair` 6, `/reports` 4, `/thunder` 1). Couverture finale `(shell)` : **96/99** `page.tsx` portent `data-constitution` (restent `inventory/articles` et `preview/lots`, redirections, et l'accueil `/` via MissionControl scopé UI-D-053).
- **Portes** : `check-design.py` **0 problème** (33 paires) · `sync-design-tokens --check` **OK** · `design-lint-hex` **OK** (0 hit) · `i18n-audit` **Total 0** · `tsc` web **exit 0**.
- **Preuves Playwright au rendu** (dev Turbopack 1440×900, clair FR, compte démo, cookies session + société, attente fin du squelette) :
  - **`/settings`** : 349 éléments, 10 champs, 48 boutons, h1 21 px (« Préférences ») — 0 uppercase, 0 < 12 px, 0 rayon > 9, 0 blur, 0 dégradé.
  - **`/account`** : 128 éléments, 7 champs, 10 boutons — 0/0/0/0/0.
  - **`/users`** : 163 éléments, 11 lignes, 1 champ, 21 boutons — 0/0/0/0/0.
  - **`/help`** : 1 682 éléments — 0/0/0/0/0.
  - **`/help/guide`** : 83 éléments — 0/0/0/0/0.
  - **`/search`** : 18 éléments — 0/0/0/0/0.
  - **`/reports`** : 347 éléments, 10 lignes, 14 boutons — 0/0/0/0/0.
  - **`/repair`** : 178 éléments, 17 boutons — 0/0/0/0/0.
  - **`/thunder`** : 377 éléments, 10 boutons — 0/0/0/0/0 (64 pulsations = points d'état « live » du centre de commande, pas des squelettes).
  - **`/shield/open`** : 32 éléments, 1 champ — 0/0/0/0/0.
  - 0 console, 0 pageError, 0 hydratation, 0 HTTP en erreur sur les 10 routes.
- **Captures** : `73-vague10-settings.png` à `82-vague10-shield-open.png` (dossier `constitution-vague10-2026-12-29`, 10 fichiers ; **111 captures réelles** au total).
- **Réserve** : preuves en mode dev ; les 28 pages scopées hors vague auditée ne sont pas rendues sur le compte démo (`/analytics`, `/backup`, `/delivery*` masquées par préférences GHOST forcées au démarrage ; les 24 autres hors registre de modules actif affichent « Module indisponible ») — portée vérifiée en source et `tsc` vert seulement. CI cumulée : run vague 6 `52286838796` annulé par concurrence (arbre cumulé validé par la vague 7, run `52287404198` success 3/3 sur `0b16eb6`) ; vagues 8–9 run `52455719805` success 3/3 sur `8bfa1c2`.
