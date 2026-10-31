# AUTHORITY ERP - Installation automatique de PostgreSQL
# Exécuter en tant qu'administrateur

$ErrorActionPreference = "Stop"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "AUTHORITY ERP - Installation PostgreSQL" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Vérifier si PostgreSQL est déjà installé
$pgPath = "C:\PostgreSQL\16\bin\psql.exe"
if (Test-Path $pgPath) {
    Write-Host "PostgreSQL est déjà installé." -ForegroundColor Green
} else {
    Write-Host "Téléchargement de PostgreSQL 16..." -ForegroundColor Yellow

    # Télécharger l'installateur
    $installerUrl = "https://get.enterprisedb.com/postgresql/postgresql-16.1-1-windows-x64.exe"
    $installerPath = "$env:TEMP\postgresql-16.exe"

    try {
        Invoke-WebRequest -Uri $installerUrl -OutFile $installerPath -UseBasicParsing
        Write-Host "Téléchargement terminé." -ForegroundColor Green
    } catch {
        Write-Host "Erreur lors du téléchargement. Veuillez télécharger manuellement depuis :" -ForegroundColor Red
        Write-Host "https://www.postgresql.org/download/windows/" -ForegroundColor Yellow
        exit 1
    }

    Write-Host "Installation de PostgreSQL..." -ForegroundColor Yellow

    # Installer silencieusement
    $installArgs = @(
        "--mode", "unattended",
        "--unattendedmodeui", "none",
        "--prefix", "C:\PostgreSQL\16",
        "--superpassword", "postgres",
        "--enable_acledit",
        "--disable_stack_builder"
    )

    $process = Start-Process $installerPath -ArgumentList $installArgs -Wait -PassThru

    if ($process.ExitCode -eq 0) {
        Write-Host "PostgreSQL installé avec succès !" -ForegroundColor Green
    } else {
        Write-Host "Erreur lors de l'installation. Code de sortie: $($process.ExitCode)" -ForegroundColor Red
        exit 1
    }
}

# Ajouter PostgreSQL au PATH
$pgBinPath = "C:\PostgreSQL\16\bin"
$currentPath = [Environment]::GetEnvironmentVariable("Path", "Machine")
if ($currentPath -notlike "*$pgBinPath*") {
    [Environment]::SetEnvironmentVariable("Path", "$currentPath;$pgBinPath", "Machine")
    $env:Path = "$env:Path;$pgBinPath"
    Write-Host "PostgreSQL ajouté au PATH." -ForegroundColor Green
}

# Créer la base de données
Write-Host ""
Write-Host "Création de la base de données 'authority'..." -ForegroundColor Yellow

$env:PGPASSWORD = "postgres"
$createdbPath = "C:\PostgreSQL\16\bin\createdb.exe"

if (Test-Path $createdbPath) {
    & $createdbPath -U postgres -h localhost authority 2>&1 | Out-Null

    if ($LASTEXITCODE -eq 0) {
        Write-Host "Base de données 'authority' créée !" -ForegroundColor Green
    } else {
        Write-Host "La base de données existe déjà ou erreur lors de la création." -ForegroundColor Yellow
    }
} else {
    Write-Host "createdb.exe non trouvé. Veuillez créer la base manuellement :" -ForegroundColor Yellow
    Write-Host "  createdb -U postgres authority" -ForegroundColor Gray
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Installation terminée !" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Vous pouvez maintenant lancer AUTHORITY ERP." -ForegroundColor Green
Write-Host ""
Write-Host "Appuyez sur une touche pour continuer..." -ForegroundColor Gray
$null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
