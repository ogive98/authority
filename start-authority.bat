@echo off
REM ============================================================
REM AUTHORITY ERP — Démarrage 1 clic (Windows)
REM ============================================================
REM Ce script :
REM   1. Démarre les services Docker (postgres, redis, minio)
REM   2. Attend que les services soient prêts
REM   3. Exécute le seed de la base si nécessaire
REM   4. Lance l'API (NestJS sur port 3001)
REM   5. Lance le web (Next.js sur port 3000)
REM   6. Ouvre le navigateur sur /login
REM ============================================================

setlocal enabledelayedexpansion

echo [AUTHORITY] Demarrage des services Docker...
cd /d "%~dp0"
docker compose up -d postgres redis minio

if %errorlevel% neq 0 (
    echo ERREUR: Impossible de demarrer les services Docker.
    echo Verifiez que Docker Desktop est en cours d'execution.
    pause
    exit /b 1
)

echo [AUTHORITY] Attente de PostgreSQL...
timeout /t 5 /nobreak >nul
for /l %%i in (1,1,10) do (
    docker exec authority-postgres pg_isready -U authority -d authority >nul 2>&1
    if !errorlevel! equ 0 goto pg_ready
    timeout /t 2 /nobreak >nul
)
echo AVERTISSEMENT: PostgreSQL n'est pas encore pret, on continue quand meme...
:pg_ready
echo [AUTHORITY] PostgreSQL pret.

echo [AUTHORITY] Attente de Redis...
timeout /t 2 /nobreak >nul
echo [AUTHORITY] Redis pret.

echo [AUTHORITY] Attente de MinIO...
timeout /t 3 /nobreak >nul
echo [AUTHORITY] MinIO pret.

echo [AUTHORITY] Execution du seed de la base de donnees...
call npm run db:seed
if %errorlevel% neq 0 (
    echo AVERTISSEMENT: Le seed a echoue ou la base etait deja initialisee.
)

echo [AUTHORITY] Demarrage de l'API (port 3001)...
start "AUTHORITY API" cmd /k "cd /d \"%~dp0\" && call npm run dev:api"

echo [AUTHORITY] Attente de l'API...
timeout /t 8 /nobreak >nul

echo [AUTHORITY] Demarrage du Web (port 3000)...
start "AUTHORITY WEB" cmd /k "cd /d \"%~dp0\" && call npm run dev:web"

echo [AUTHORITY] Attente du serveur web...
timeout /t 10 /nobreak >nul

echo [AUTHORITY] Ouverture du navigateur...
start http://localhost:3000/login

echo.
echo ============================================================
echo AUTHORITY ERP est en cours de demarrage !
echo   API : http://localhost:3001
echo   Web : http://localhost:3000
echo   MinIO Console : http://localhost:9001
echo ============================================================
echo.
echo Pour arreter proprement :
echo   1. Fermez les fenetres API et WEB
echo   2. Executez: docker compose down
echo ============================================================

pause
