# Configuration AUTHORITY ERP

## Base de données PostgreSQL

L'application nécessite PostgreSQL. Configurez la connexion dans le fichier `.env` situé dans :

**Windows :**
```
C:\Users\[VotreNom]\AppData\Roaming\authority-desktop\.env
```

**macOS :**
```
~/Library/Application Support/authority-desktop/.env
```

**Linux :**
```
~/.config/authority-desktop/.env
```

### Exemple de configuration

```env
# PostgreSQL (obligatoire)
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/authority

# Redis (optionnel, pour les jobs asynchrones)
# REDIS_URL=redis://localhost:6379

# Application
NODE_ENV=production
PORT=3001
```

### Créer la base de données

```bash
# Se connecter à PostgreSQL
psql -U postgres

# Créer la base
CREATE DATABASE authority;

# Quitter
\q
```

Les migrations seront appliquées automatiquement au premier démarrage.

## Ports utilisés

- **3000** : Application web (Next.js)
- **3001** : API (NestJS)
- **3100** : Portal client (si utilisé)

## Dépannage

### "Internal Server Error"

1. Vérifiez que PostgreSQL est installé et démarré
2. Vérifiez le fichier `.env` dans le dossier de configuration
3. Consultez les logs dans le dossier de configuration

### Logs

Les logs de l'application se trouvent dans :
- **Windows :** `%APPDATA%\authority-desktop\logs\`
- **macOS :** `~/Library/Logs/authority-desktop/`
- **Linux :** `~/.config/authority-desktop/logs/`

## Support

Pour toute question, contactez : support@authority.local
