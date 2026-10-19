@echo off
setlocal
REM ============================================================
REM AUTHORITY ERP - Demarrage 1 clic (Windows)
REM
REM   1. Arrete les serveurs dev existants (API 3001, Web 3000)
REM   2. Demarre Docker : postgres, redis, minio
REM   3. Applique les migrations Prisma (idempotent)
REM   4. Seed UNIQUEMENT si la base est vierge - le seed purge
REM      des donnees, jamais sur une base deja remplie
REM   5. Lance l'API (3001) et le Web (3000)
REM   6. Ouvre le navigateur sur /login
REM ============================================================
title AUTHORITY - Demarrage
cd /d "%~dp0"

where docker >nul 2>&1
if errorlevel 1 (
    echo ERREUR: Docker n'est pas disponible dans le PATH.
    echo Lancez Docker Desktop puis relancez ce script.
    pause
    exit /b 1
)

if not exist ".env" (
    echo ERREUR: fichier .env manquant.
    echo Copiez .env.example vers .env, ajustez les valeurs, puis relancez.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [AUTHORITY] Installation des dependances - premier lancement...
    call npm install
    if errorlevel 1 (
        echo ERREUR: npm install a echoue.
        pause
        exit /b 1
    )
)

echo [AUTHORITY] Arret des serveurs dev existants...
call npm run stop:api -w api >nul 2>&1
for /f "tokens=5" %%a in ('netstat -ano ^| findstr /c:":3000 " ^| findstr LISTENING') do (
    tasklist /fi "PID eq %%a" 2>nul | findstr /i node >nul 2>&1 && taskkill /PID %%a /T /F >nul 2>&1
)
netstat -ano | findstr /c:":3000 " | findstr LISTENING >nul 2>&1
if not errorlevel 1 (
    echo AVERTISSEMENT: le port 3000 reste occupe par une autre application.
)

echo [AUTHORITY] Demarrage des services Docker...
docker compose up -d postgres redis minio
if errorlevel 1 (
    echo ERREUR: impossible de demarrer les services Docker.
    echo Verifiez que Docker Desktop est en cours d'execution.
    pause
    exit /b 1
)

echo [AUTHORITY] Attente de PostgreSQL...
for /l %%i in (1,1,30) do (
    docker exec authority-postgres pg_isready -U authority -d authority >nul 2>&1 && goto pg_ready
    ping -n 3 127.0.0.1 >nul
)
echo ERREUR: PostgreSQL ne repond pas apres environ 60 secondes.
pause
exit /b 1
:pg_ready

set HAS_USERS=
for /f "delims=" %%c in ('docker exec authority-postgres psql -U authority -d authority -t -A -c "SELECT 1 FROM iam_user LIMIT 1" 2^>nul') do set HAS_USERS=%%c

echo [AUTHORITY] Application des migrations Prisma...
call npm run db:deploy
if errorlevel 1 (
    echo ERREUR: les migrations Prisma ont echoue.
    pause
    exit /b 1
)

if not defined HAS_USERS (
    echo [AUTHORITY] Base vierge - seed initial...
    call npm run db:seed
    if errorlevel 1 (
        echo ERREUR: le seed a echoue.
        pause
        exit /b 1
    )
    echo NOTE: mot de passe Super Admin = AUTHORITY_SUPER_ADMIN_PASSWORD dans .env
) else (
    echo [AUTHORITY] Base deja initialisee - seed ignore pour proteger les donnees.
)

echo [AUTHORITY] Demarrage de l'API sur le port 3001...
start "AUTHORITY API" cmd /k "call npm run dev:api"

echo [AUTHORITY] Attente de l'API...
for /l %%i in (1,1,45) do (
    curl -s -o nul http://127.0.0.1:3001 && goto api_ready
    ping -n 3 127.0.0.1 >nul
)
echo AVERTISSEMENT: l'API ne repond pas encore - on continue quand meme.
:api_ready

echo [AUTHORITY] Demarrage du Web sur le port 3000...
start "AUTHORITY WEB" cmd /k "call npm run dev:web"

echo [AUTHORITY] Attente du serveur web...
for /l %%i in (1,1,60) do (
    curl -s -o nul http://127.0.0.1:3000 && goto web_ready
    ping -n 3 127.0.0.1 >nul
)
echo AVERTISSEMENT: le web ne repond pas encore - le navigateur va s'ouvrir quand meme.
:web_ready

start http://localhost:3000/login

echo.
echo ============================================================
echo AUTHORITY ERP demarre !
echo   Web          : http://localhost:3000
echo   API          : http://localhost:3001
echo   MinIO admin  : http://localhost:9001 - utilisateur: authority
echo   Postgres     : localhost:5433 - utilisateur: authority
echo   Super Admin  : http://localhost:3000/super-admin/login
echo   Identifiants SA : variables AUTHORITY_SUPER_ADMIN_* dans .env
echo ============================================================
echo Pour arreter : fermez les fenetres AUTHORITY API et AUTHORITY WEB
echo puis executez:  docker compose down
echo ============================================================
pause
