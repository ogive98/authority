# Responsive and RTL Standards

**Statut :** proposé — RTL **prospectif** (aucune langue RTL active aujourd'hui)
**Date :** 2026-12-21
**Périmètre :** web, portails, PWA, X, Electron
**Dépend de :** [DESIGN-TOKENS.md](DESIGN-TOKENS.md), [TYPOGRAPHY-SYSTEM.md](TYPOGRAPHY-SYSTEM.md)
**Utilisé par :** [UI-QUALITY-GATES.md](UI-QUALITY-GATES.md)

## 1. Langues et direction (état réel)

- Locales supportées dans l'application web : **fr** et **it** uniquement (`lib/i18n/locale.ts`, `ShellLocale = "fr" | "it"`).
- **Aucune prise en charge RTL** dans le code (une seule occurrence liée à l'éditeur d'étiquettes). L'arabe n'est pas une langue cible actuelle → règles RTL ci-dessous **prospectives** (UI-D-007).
- Langue forcée par attribut `lang` sur `<html>` et cookie `authority_locale` ; les libellés passent par le catalogue i18n (fichiers `fr`/`it-web-*.json`).

## 2. Largeurs de référence (obligatoires pour chaque écran modifié)

| Largeur | Contexte |
|---|---|
| **1440×900** | référence desktop / captures de documentation |
| **1280×720** | petit portable |
| **768** | tablette / fenêtre étroite |
| **390×844** | mobile (barre de navigation inférieure) |

Le shell desktop Electron et le web partagent la même mise en page ; aucune fonctionnalité ne disparaît en largeur réduite (les tableaux défilent, les actions restent accessibles).

## 3. Règles de mise en page et de débordement

1. **Aucun défilement horizontal de page** : `scrollWidth <= clientWidth` sur `html`/`body` à toutes les largeurs testées. Les tableaux et onglets défilent **dans** leur conteneur.
2. **Grilles fluides** : colonnes qui se replient (ex. KPI 5 colonnes → 2 → 1) ; pas de largeur fixe en px pour un bloc de contenu.
3. **Fenêtres** : largeur bornée au viewport (`max-width: min(…, calc(100vw - 2rem))`), hauteur bornée, contenu défilant.
4. **Textes longs / traductions** : l'italien est plus long que le français — tester chaque écran en IT ; libellés tronqués avec info-bulle si nécessaire ; jamais de chevauchement titre/sous-titre.
5. **Nombres, dates, devises** : jamais de largeur figée qui coupe un montant (ex. `1 764 640 TND`) ; `tabular-nums`, `whitespace-nowrap` sur les valeurs KPI.
6. **Zones tactiles** : cibles ≥ 24×24 px (WCAG 2.2), 44 px recommandé sur mobile.
7. **Images et graphiques** : `max-width: 100%`, ratio préservé.

## 4. Règles RTL (prospectives — si une langue RTL est décidée)

- Spécifier `dir="rtl"` sur `<html>` par la locale ; utiliser les **propriétés logiques** (`margin-inline`, `padding-inline`, `inset-inline`, `text-align: start`) dans tout nouveau CSS.
- Miroir uniquement pour les icônes et éléments directionnels ; conserver LTR les codes, e-mails, IBAN, références techniques (`dir="ltr"` isolé).
- Chiffres et devises : format `Intl` avec la locale RTL ; vérifier l'ordre signe/montant.
- La police arabe provient du **repli système** (UI-D-003) ; vérifier hauteur de ligne et raccord avec Geist.
- Toute activation RTL ouvre un lot dédié avec captures dans les deux directions.
