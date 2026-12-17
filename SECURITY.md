# Sécurité

## Versions supportées

- Desktop : dernière version `1.0.x` publiée
- API, web et portail : branche `main`

## Signaler une vulnérabilité

Ne pas ouvrir d'issue publique. Utiliser le signalement privé de vulnérabilité du dépôt `ogive98/authority` (GitHub Security Advisories) ou contacter directement le mainteneur.

Indiquer la version, le chemin d'accès concerné et les étapes de reproduction. Ne joindre aucun secret, jeton ou donnée personnelle réelle.

## Périmètre

- API métier (le realm d'administration est hébergé dans le projet séparé authority-control-center)
- Applications web et portail client
- Pack desktop et conteneur de mise à jour `.authupdate`
- Endpoints de licence `bootstrap` (accès loopback uniquement)

## Mesures en place

- Sessions métier isolées par realm, step-up TOTP pour les opérations sensibles
- Audit chaîné des mutations sensibles
- Licence signée, ancrages anti-réinstallation et détection de recul d'horloge
- Conteneur de mise à jour vérifié par manifeste, SHA-256 et signature Ed25519 (clé publique épinglée dans l'application, clé privée hors dépôt en secret GitHub Actions)
- Secrets uniquement en variables d'environnement ou stockage système, jamais dans le dépôt

## Hygiène

- Ne jamais exposer `.env`, PAT, tokens, secrets TOTP ou hashes de mots de passe
- Révoquer et remplacer tout secret ayant pu être exposé
- Utiliser un poste de test distinct du poste de production pour les artefacts desktop