# MASTER PROMPT — AUTHORITY SHIELD
## Constitution technique, cahier des charges et spécification fonctionnelle

**Projet :** AUTHORITY SHIELD  
**Module documentaire :** AUTHORITY FILE SHIELD  
**Application hôte :** AUTHORITY ERP  
**Environnement :** Application desktop standalone Electron, fonctionnement local et hors ligne  
**Priorité :** Confidentialité, intégrité, sécurité, stabilité et performances.

---

# 1. MISSION GÉNÉRALE

Tu interviens sur un ERP existant appelé AUTHORITY, actuellement développé sous forme d'application desktop standalone Electron.

L'application est déjà presque terminée. L'objectif n'est absolument pas de reconstruire AUTHORITY, de remplacer son architecture ou de réécrire ses fonctionnalités.

Ta mission consiste à concevoir et intégrer un système de sécurité avancé appelé **AUTHORITY SHIELD**.

AUTHORITY SHIELD doit constituer une couche de protection complémentaire, capable de protéger les données, les documents professionnels, les fichiers archivés, les clés cryptographiques et l'intégrité des opérations.

Le système doit être modulaire, indépendant dans son fonctionnement interne et intégré naturellement à l'interface existante d'AUTHORITY.

Il doit fonctionner sans connexion Internet et ne doit pas dépendre d'un serveur cloud.

# 2. PRINCIPES FONDAMENTAUX

Les principes suivants sont obligatoires :

1. Ne jamais reconstruire AUTHORITY.
2. Ne jamais remplacer une fonctionnalité existante.
3. Ne jamais modifier inutilement le fonctionnement métier.
4. Ne jamais imposer une migration de base de données sans validation.
5. Ne jamais supprimer les données originales sans procédure validée.
6. Préserver la compatibilité avec les documents et archives existants.
7. Concevoir SHIELD comme une extension modulaire.
8. Centraliser les opérations cryptographiques dans un moteur dédié.
9. Séparer les autorisations métier des autorisations cryptographiques.
10. Garantir une utilisation fluide, même sur des ordinateurs aux ressources limitées.
11. Prévoir les sauvegardes, la récupération et la continuité de fonctionnement.
12. Maintenir une traçabilité complète des opérations de sécurité.

Toute modification structurelle doit être documentée et soumise à validation avant exécution.

# 3. ARCHITECTURE GÉNÉRALE

Concevoir AUTHORITY SHIELD selon les composants suivants :

## 3.1 SHIELD CORE

Moteur central de sécurité.

Responsabilités :
- Gestion des politiques de sécurité.
- Coordination des composants SHIELD.
- Gestion des sessions sécurisées.
- Vérification des autorisations.
- Communication sécurisée avec AUTHORITY.
- Gestion des événements de sécurité.
- Contrôle des opérations sensibles.
- Vérification de l'état général du système.

Le Core ne doit contenir aucune logique métier propre aux modules ERP.

## 3.2 SECURITY BROKER

Point de passage obligatoire pour les opérations sensibles.

Fonctionnalités :
- Authentification des demandes.
- Vérification des permissions.
- Validation des sessions.
- Contrôle des opérations de chiffrement et déchiffrement.
- Contrôle des exports.
- Contrôle des ouvertures et impressions.
- Application des politiques d'accès.
- Refus des demandes non autorisées.

Aucun composant métier ne doit pouvoir accéder directement aux clés cryptographiques.

## 3.3 CRYPTO ENGINE

Moteur cryptographique centralisé.

Fonctionnalités :
- Chiffrement des documents.
- Déchiffrement contrôlé.
- Génération de clés.
- Gestion des clés individuelles.
- Gestion des clés du coffre.
- Rotation des clés.
- Vérification cryptographique.
- Gestion des versions des formats chiffrés.
- Vérification de l'intégrité des fichiers.

Utiliser des algorithmes et bibliothèques cryptographiques éprouvés.

Spécifications :
- AES-256-GCM pour le chiffrement authentifié des fichiers.
- Nonce unique pour chaque opération de chiffrement.
- Clé de données indépendante (DEK) pour chaque fichier.
- Clés de données protégées par une clé maîtresse (KEK).
- Argon2id pour la dérivation de clés à partir d'un secret utilisateur lorsque nécessaire.
- SHA-256 ou SHA-384 pour les empreintes.
- Ed25519 pour les signatures lorsque pertinent.

Les clés doivent être protégées par les mécanismes sécurisés du système d'exploitation, notamment Windows DPAPI, avec prise en charge des mécanismes équivalents sur les autres systèmes si nécessaire.

Prévoir une compatibilité TPM 2.0 lorsqu'il est disponible.

Ne jamais :
- Stocker les clés en clair dans le code.
- Placer des secrets dans les logs.
- Utiliser des algorithmes cryptographiques maison.
- Réutiliser un nonce avec la même clé.
- Exposer directement les clés à l'interface utilisateur.

## 3.4 FILE SHIELD ENGINE

Moteur spécialisé dans la protection documentaire.

Il doit protéger les documents créés, importés, consultés et archivés dans AUTHORITY.

Catégories :
- Factures.
- Bons de livraison.
- Bons de commande.
- Devis.
- Documents comptables.
- Documents commerciaux.
- Documents administratifs.
- Documents PDF.
- Documents Excel.
- Documents Word.
- Images et pièces jointes.
- Archives professionnelles.
- Autres fichiers autorisés.

## 3.5 FORENSIC INTEGRITY ENGINE

Moteur de contrôle d'intégrité et de traçabilité.

Fonctionnalités :
- Calcul des empreintes.
- Détection des modifications.
- Détection des fichiers corrompus.
- Vérification des archives.
- Vérification des signatures.
- Détection des incohérences.
- Historique des opérations.
- Conservation des éléments nécessaires aux investigations autorisées.
- Production de rapports d'intégrité.

## 3.6 BACKUP & RECOVERY ENGINE

Fonctionnalités :
- Sauvegardes du coffre.
- Sauvegardes des métadonnées.
- Protection des clés de récupération.
- Restauration contrôlée.
- Vérification des sauvegardes.
- Tests périodiques de restauration.
- Gestion des versions.
- Détection des sauvegardes incomplètes.
- Procédures de récupération après panne.

# 4. AUTHORITY FILE SHIELD — COFFRE DOCUMENTAIRE

Créer un coffre documentaire sécurisé intégré à AUTHORITY.

Son objectif est de protéger les documents professionnels contre les accès non autorisés et les modifications non détectées.

## 4.1 Fonctionnement

Lorsqu'un document est archivé dans AUTHORITY :

1. Identifier le document.
2. Vérifier son origine.
3. Calculer son empreinte initiale.
4. Vérifier les droits de l'utilisateur.
5. Générer une clé de données unique.
6. Chiffrer le contenu.
7. Protéger la clé de données.
8. Enregistrer le document dans le coffre.
9. Vérifier l'intégrité du résultat.
10. Enregistrer l'opération dans l'audit.

Le document doit être accessible normalement depuis AUTHORITY aux utilisateurs autorisés.

Le chiffrement doit être transparent pour l'utilisateur dans son utilisation quotidienne.

## 4.2 Modes de protection

Prévoir trois modes :

**Protection automatique**
- Chiffrement automatique lors de l'archivage.
- Protection des nouveaux documents.
- Application des politiques définies par l'administrateur.

**Protection manuelle**
- Sélection d'un document.
- Action « Chiffrer et protéger ».
- Confirmation.
- Vérification du résultat.

**Protection hybride**
- Protection automatique des catégories sélectionnées.
- Protection manuelle des autres documents.

## 4.3 Gestion des documents externes

Prévoir :
- Import de fichiers externes.
- Import de dossiers sélectionnés.
- Chiffrement des copies importées.
- Conservation de l'original par défaut.
- Vérification de l'intégrité.
- Gestion des doublons.
- Détection des fichiers déjà protégés.
- Historique de provenance.
- Possibilité de choisir la politique de conservation.

Ne jamais remplacer un original avant validation du fichier chiffré, vérification de sa restauration et validation des exigences de conservation applicables.

Ne pas surveiller ni modifier arbitrairement l'ensemble du système de fichiers.

## 4.4 Format des fichiers protégés

Créer un format de conteneur versionné, par exemple :

`.authvault`

Le conteneur doit comporter :
- Identifiant du format.
- Version.
- Identifiant du document.
- Identifiant de clé.
- Algorithme utilisé.
- Nonce.
- Données chiffrées.
- Tag d'authentification.
- Métadonnées minimales nécessaires.

Les noms internes et identifiants techniques doivent éviter de divulguer inutilement des informations commerciales.

Le format doit rester documenté et permettre une évolution future.

# 5. OUVERTURE DES DOCUMENTS ET INTÉGRATION WINDOWS

L'ouverture doit être simple pour les utilisateurs autorisés.

## 5.1 Double-clic sur un fichier protégé

Prévoir une association de fichiers Windows pour le format `.authvault`.

Lorsqu'un utilisateur double-clique sur un fichier :
- Windows identifie le format.
- L'application AUTHORITY ou son composant SHIELD prend en charge la demande.
- L'utilisateur est authentifié.
- Les permissions sont vérifiées.
- Le fichier est déchiffré uniquement si l'accès est autorisé.
- Le document est ouvert dans l'application appropriée.

Lorsqu'un logiciel ordinaire tente d'ouvrir directement le conteneur chiffré, son contenu ne doit pas être interprété comme un document PDF, Word ou Excel valide.

Prévoir un comportement Windows cohérent pour un format non pris en charge, avec un message de format non reconnu ou d'application incompatible.

## 5.2 Ouverture sans autorisation

Si l'utilisateur ne dispose pas des permissions nécessaires :
- Refuser le déchiffrement.
- Ne jamais exposer le contenu.
- Ne jamais transmettre la clé.
- Enregistrer la tentative.
- Retourner un code d'erreur approprié.
- Préserver le fichier chiffré.

Exemples de codes :
- AS-ACCESS-001 : accès refusé.
- AS-KEY-002 : clé indisponible.
- AS-INTEGRITY-003 : intégrité non vérifiée.
- AS-FILE-004 : format non reconnu.
- AS-SESSION-005 : session invalide.

Les messages doivent être professionnels, cohérents avec Windows et AUTHORITY, et ne pas divulguer d'informations sensibles.

# 6. GESTION DES FICHIERS TEMPORAIRES

La consultation et l'impression de documents peuvent nécessiter une représentation déchiffrée.

Prévoir :

- Utilisation de la mémoire lorsque possible.
- Répertoire temporaire privé lorsque nécessaire.
- Permissions Windows restrictives.
- Noms temporaires non descriptifs.
- Durée de conservation minimale.
- Nettoyage contrôlé après utilisation.
- Contrôle des sessions.
- Journalisation des opérations.
- Gestion des interruptions et des plantages.

Les fichiers temporaires, miniatures, aperçus, index, caches et exports doivent être intégrés à la politique de protection.

Documenter les limites de protection des fichiers temporaires, de la mémoire, du système d'exploitation et du spooler d'impression.

Ne jamais annoncer un effacement sécurisé garanti sur SSD.

# 7. IMPRESSION ET EXPORTATION

L'impression doit continuer à fonctionner avec les imprimantes et logiciels déjà utilisés par AUTHORITY.

Fonctionnalités :
- Impression contrôlée.
- Vérification des permissions.
- Autorisation d'impression selon le rôle.
- Historique des impressions.
- Journalisation des exports.
- Gestion des PDF.
- Gestion des impressions externes.
- Gestion des erreurs d'impression.
- Contrôle des fichiers temporaires.

Prévoir un fonctionnement compatible avec les modèles d'impression et les outils externes existants.

Une opération d'impression doit pouvoir être tracée sans enregistrer le contenu du document dans les journaux.

# 8. GESTION DES UTILISATEURS ET DES AUTORISATIONS

Créer un système de permissions détaillé.

Permissions possibles :

- Consulter les documents.
- Ouvrir les documents.
- Chiffrer.
- Déchiffrer.
- Importer.
- Exporter.
- Imprimer.
- Supprimer selon politique de conservation.
- Gérer les clés.
- Gérer le coffre.
- Restaurer.
- Consulter les journaux.
- Administrer SHIELD.

Prévoir :
- Permissions individuelles.
- Permissions par rôle.
- Permissions par catégorie documentaire.
- Permissions par utilisateur.
- Permissions par société ou établissement si AUTHORITY utilise cette organisation.
- Sessions sécurisées.
- Révocation des accès.
- Historique des changements de permissions.

L'administrateur métier ne doit pas obtenir automatiquement tous les pouvoirs cryptographiques.

# 9. KEY MANAGEMENT

Créer un centre de gestion des clés.

Fonctionnalités :
- Création des clés.
- Protection des clés.
- Rotation.
- Révocation.
- Sauvegarde sécurisée.
- Récupération.
- Identification des clés utilisées.
- Vérification de leur disponibilité.
- Gestion des clés orphelines.
- Gestion des versions.

Prévoir une clé de récupération distincte et une procédure de récupération testée.

La récupération doit pouvoir être soumise à une double validation lorsque cette politique est activée.

Une perte de clé ne doit jamais être masquée par une fausse réussite de restauration.

# 10. AUDIT ET FORENSIC INTEGRITY

Créer un journal de sécurité détaillé.

Enregistrer :
- Identifiant de l'utilisateur.
- Identifiant de session.
- Date et heure.
- Identifiant du document.
- Opération réalisée.
- Résultat.
- Code d'erreur.
- Origine de la demande.
- Type d'opération.
- Informations techniques nécessaires.

Événements à tracer :
- Chiffrement.
- Déchiffrement.
- Ouverture.
- Fermeture.
- Exportation.
- Impression.
- Importation.
- Modification des permissions.
- Rotation des clés.
- Restauration.
- Tentative d'accès refusée.
- Échec d'intégrité.
- Échec de récupération.

Les journaux ne doivent jamais contenir :
- Contenu des documents.
- Clés cryptographiques.
- Mots de passe.
- Secrets de récupération.
- Données confidentielles inutiles.

Prévoir :
- Journal append-only.
- Chaînage cryptographique des événements.
- Checkpoints signés.
- Détection des suppressions et modifications.
- Export des journaux.
- Rapports d'audit.
- Conservation contrôlée.
- Possibilité de vérifier les journaux sur un support indépendant.

# 11. INTERFACE UTILISATEUR

L'interface SHIELD doit être intégrée dans AUTHORITY.

Créer une rubrique :

**AUTHORITY SHIELD**

Avec les pages suivantes :

1. Overview.
2. Secure Vault.
3. Documents.
4. Automatic Protection.
5. Access Management.
6. Key Management.
7. Integrity Center.
8. Security Audit.
9. Backup & Recovery.
10. Settings.

## 11.1 Dashboard

Afficher :
- État général de SHIELD.
- Nombre de documents protégés.
- Nombre de documents vérifiés.
- Dernière sauvegarde.
- État des clés.
- État de l'intégrité.
- Tentatives d'accès refusées.
- Alertes.
- Opérations récentes.

## 11.2 Secure Vault

Fonctionnalités :
- Recherche.
- Filtres.
- Catégories.
- Dates.
- Utilisateurs.
- État du chiffrement.
- État de l'intégrité.
- Consultation autorisée.
- Export contrôlé.
- Historique.

## 11.3 Design

Respecter la constitution visuelle existante d'AUTHORITY.

Style :
- Premium.
- Minimaliste.
- Inspiré de macOS et iOS.
- Soft Glass.
- Hiérarchie visuelle claire.
- Animations discrètes.
- Faible consommation de ressources.
- Icônes cohérentes.
- Pas de grandes cartes colorées inutiles.
- Pas de cadres excessifs.
- Pas d'espaces vides injustifiés.

L'interface doit être entièrement intégrée au système de navigation et aux paramètres existants.

# 12. PROTECTION DES MÉTADONNÉES ET DES COPIES

Ne pas limiter la protection au seul fichier principal.

Étudier et protéger selon les possibilités de l'architecture existante :
- Métadonnées.
- Index de recherche.
- Miniatures.
- Aperçus.
- Caches.
- Copies temporaires.
- Archives.
- Exports.
- Sauvegardes.
- Fichiers intermédiaires.

Réduire au minimum les informations exposées en clair.

Les fonctionnalités de recherche doivent rester rapides et utilisables.

# 13. SAUVEGARDES ET RÉCUPÉRATION

Le système doit être capable de restaurer les documents et leurs clés.

Prévoir :
- Sauvegarde locale.
- Sauvegarde sur support externe.
- Sauvegarde chiffrée.
- Versionnement.
- Vérification d'intégrité.
- Restauration sélective.
- Restauration complète.
- Test de restauration.
- Détection des fichiers manquants.
- Détection des clés manquantes.
- Rapport de récupération.

La sauvegarde des documents et celle des clés doivent être coordonnées.

Un coffre sans possibilité de récupération des clés ne doit jamais être considéré comme correctement sauvegardé.

# 14. SÉCURITÉ DU SYSTÈME WINDOWS

Étudier l'intégration avec :
- Windows DPAPI.
- TPM 2.0.
- Windows Credential Manager lorsque pertinent.
- Permissions NTFS.
- Contrôle des processus.
- Protection des répertoires.
- Chiffrement intégral du disque BitLocker lorsqu'il est disponible.
- Gestion des sessions Windows.
- Démarrage et fermeture sécurisés.

Prévoir une gestion cohérente des droits et des erreurs Windows.

# 15. PERFORMANCE ET STABILITÉ

AUTHORITY SHIELD ne doit pas ralentir sensiblement AUTHORITY.

Exigences :
- Traitement asynchrone.
- Streaming des gros fichiers.
- Pas de chargement intégral inutile des fichiers en mémoire.
- Traitement par blocs.
- Gestion des files de tâches.
- Limitation de la concurrence.
- Annulation contrôlée.
- Gestion des erreurs.
- Reprise des opérations interrompues.
- Monitoring CPU/RAM.
- Gestion des accès disque.
- Protection contre les blocages.
- Aucun traitement cryptographique lourd sur le thread principal Electron.

Le moteur SHIELD doit rester isolé autant que possible des composants UI et des fonctionnalités métier.

# 16. ARCHITECTURE ET COMPATIBILITÉ AVEC AUTHORITY

Avant toute implémentation :

1. Analyser intégralement le projet existant.
2. Identifier l'architecture Electron réelle.
3. Identifier le backend local.
4. Identifier la base de données réellement utilisée.
5. Identifier le système de stockage documentaire.
6. Identifier les mécanismes d'authentification.
7. Identifier les rôles et permissions existants.
8. Identifier les mécanismes d'archivage.
9. Identifier les mécanismes d'impression.
10. Identifier les sauvegardes existantes.
11. Identifier les dépendances cryptographiques déjà présentes.
12. Identifier les risques de régression.

Produire un rapport de compatibilité avant toute modification.

Ne pas supposer que les technologies, chemins, tables ou services existent sans les avoir vérifiés.

Concevoir les interfaces entre AUTHORITY et SHIELD à travers des contrats clairement définis.

Éviter les dépendances directes entre les composants métier et les mécanismes internes du moteur cryptographique.

# 17. INTÉGRATION PROGRESSIVE

Développer par phases indépendantes.

## PHASE 0 — AUDIT

- Analyse du code.
- Cartographie des fichiers.
- Cartographie des données.
- Analyse des risques.
- Analyse des dépendances.
- Vérification des possibilités d'intégration.

Livrable : rapport d'audit et architecture cible.

Aucune modification du code à cette phase.

## PHASE 1 — SHIELD FOUNDATION

- SHIELD Core.
- Security Broker.
- Crypto Engine.
- Gestion sécurisée des clés.
- Contrats d'intégration.
- Journal de sécurité.
- Tests unitaires.

## PHASE 2 — FILE SHIELD

- Format `.authvault`.
- Chiffrement documentaire.
- Déchiffrement contrôlé.
- Coffre documentaire.
- Importation.
- Vérification d'intégrité.
- Ouverture depuis AUTHORITY.

## PHASE 3 — WINDOWS INTEGRATION

- Association des fichiers.
- Ouverture par double-clic.
- Gestion des erreurs.
- Intégration Windows.
- Gestion des fichiers temporaires.
- Compatibilité impression.

## PHASE 4 — ACCESS CONTROL

- Permissions détaillées.
- Gestion des rôles.
- Gestion des sessions.
- Gestion des clés.
- Récupération contrôlée.

## PHASE 5 — FORENSIC INTEGRITY

- Audit append-only.
- Chaînage des événements.
- Vérification des fichiers.
- Checkpoints.
- Rapports.
- Alertes.

## PHASE 6 — BACKUP & RECOVERY

- Sauvegardes.
- Restauration.
- Vérification.
- Tests de récupération.
- Documentation.

## PHASE 7 — DASHBOARD & FINALISATION

- Interface complète.
- Paramètres.
- Monitoring.
- Optimisation.
- Tests de non-régression.
- Documentation utilisateur et technique.

Chaque phase doit être terminée, testée et validée avant de passer à la suivante.

# 18. TESTS OBLIGATOIRES

Prévoir notamment :

- Chiffrement d'un PDF.
- Déchiffrement d'un PDF.
- Chiffrement d'un fichier volumineux.
- Tentative d'ouverture sans autorisation.
- Tentative d'accès avec session expirée.
- Modification d'un fichier chiffré.
- Corruption d'un conteneur.
- Clé manquante.
- Clé invalide.
- Perte de connexion à un composant local.
- Fermeture brutale d'AUTHORITY.
- Arrêt de Windows pendant une opération.
- Restauration d'une sauvegarde.
- Vérification de l'impression.
- Vérification de l'export.
- Vérification des journaux.
- Vérification des permissions.
- Tests de performance CPU/RAM.
- Tests de non-régression de toutes les fonctionnalités existantes.

Aucun document original ne doit être perdu lors d'un test.

# 19. GOUVERNANCE ET CONTRÔLE DES MODIFICATIONS

Respecter impérativement les règles suivantes :

- Faire une sauvegarde avant toute intervention.
- Ne jamais lancer une migration sans validation.
- Ne jamais supprimer une ancienne fonctionnalité sans validation.
- Ne jamais remplacer un système existant sans analyse de compatibilité.
- Ne jamais effectuer un push Git sans autorisation.
- Ne jamais passer à la phase suivante sans validation.
- Documenter chaque modification.
- Fournir les fichiers créés et modifiés.
- Expliquer les risques.
- Fournir les résultats des tests.
- Prévoir un mécanisme de rollback.

En cas de doute sur une modification structurelle, s'arrêter et demander une validation.

# 20. LIVRABLES ATTENDUS

Créer une documentation technique complète comprenant :

- Architecture générale.
- Diagrammes de composants.
- Diagrammes de flux.
- Contrats d'intégration.
- Architecture cryptographique.
- Format `.authvault`.
- Modèle de permissions.
- Gestion des clés.
- Modèle d'audit.
- Architecture des sauvegardes.
- Architecture de récupération.
- Plan de tests.
- Plan de migration éventuelle.
- Procédure de rollback.
- Documentation utilisateur.
- Documentation de maintenance.
- Guide d'administration.
- Guide de récupération.

Prévoir une structure documentaire dédiée :

`docs/AUTHORITY-SHIELD/`

Avec des sous-dossiers :
- `00-CONSTITUTION`
- `01-ARCHITECTURE`
- `02-CRYPTOGRAPHY`
- `03-FILE-SHIELD`
- `04-ACCESS-CONTROL`
- `05-AUDIT-INTEGRITY`
- `06-BACKUP-RECOVERY`
- `07-WINDOWS-INTEGRATION`
- `08-TESTING`
- `09-OPERATIONS`

# 21. OBJECTIF FINAL

Le résultat doit être un AUTHORITY SHIELD professionnel, robuste, modulaire et évolutif.

Il doit permettre à AUTHORITY de disposer :

- D'un moteur cryptographique centralisé.
- D'un coffre documentaire chiffré.
- D'une gestion avancée des clés.
- D'un contrôle précis des accès.
- D'une ouverture documentaire sécurisée.
- D'une intégration Windows.
- D'une protection des documents archivés.
- D'une traçabilité des opérations.
- D'une vérification d'intégrité.
- D'une stratégie de sauvegarde et de récupération.
- D'un tableau de bord de sécurité.

L'ensemble doit fonctionner localement, y compris hors ligne, et s'intégrer à l'application existante sans en compromettre la stabilité.

**RÈGLE FINALE :** la priorité absolue est de protéger AUTHORITY sans casser AUTHORITY. La sécurité doit être ajoutée progressivement, mesurée, testée et validée à chaque étape.