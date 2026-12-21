# Iconography System

**Statut :** proposé
**Date :** 2026-12-21
**Périmètre :** toutes les interfaces AUTHORITY legacy
**Dépend de :** [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md), [DESIGN-TOKENS.md](DESIGN-TOKENS.md)
**Utilisé par :** [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [NAVIGATION-AND-INTERACTION-SYSTEM.md](NAVIGATION-AND-INTERACTION-SYSTEM.md)

## 1. État actuel du code

- Bibliothèque unique : **Lucide** (`lucide-react`, `^1.40.0`) dans `apps/web` et `apps/portal-pwa`.
- Icônes de modules : table `apps/web/src/components/shell/module-icons.ts` ; personnalité d'icônes : `icon-personality.ts`.
- Marques : `apps/web/src/components/brand/` (logos AUTHORITY et société cliente) ; X : `AuthorityWordmark.tsx` ; splash Electron : ressources dédiées (gelé).
- Icônes décoratives posées `aria-hidden` ; boutons icône-seuls porteurs d'un `aria-label` (ex. « Mode sombre »). À généraliser.
- Aucune bibliothèque d'illustration, aucun pictogramme stock, aucun emoji.

## 2. Règles

1. **Une seule famille** : Lucide (trait cohérent). Aucune importation d'une autre bibliothèque d'icônes ; pas d'emoji comme icône.
2. **Un pictogramme par action** ; une icône n'accompagne jamais un libellé si elle n'apporte pas de sens.
3. **Tailles** : échelle bornée 12 / 14 / 16 / 18 / 20 px ; les icônes de tuile peuvent dépasser (24 px) ; jamais d'icône plus haute que la ligne de texte qu'elle accompagne.
4. **Couleur** : héritée du texte (`currentColor`) ou token sémantique ; une icône d'état double toujours un texte de statut (jamais la couleur seule).
5. **Personnalisation AUTHORITY** : uniquement via les marques existantes (`components/brand`) ; pas d'illustration dessinée à la main sans document dédié (à créer si le Lot 5 en produit).
6. **RTL** : seules les icônes directionnelles (flèches, chevrons de navigation) sont miroir en RTL ; les autres restent.
7. **Survol/actif** : icône d'item actif du rail en couleur de rôle, jamais lime sur lime.
8. **Audit** : le Lot 5 inventorie toute icône utilisée (module, action, statut), remplace les cas hors règles et documente la table dans ce fichier.
