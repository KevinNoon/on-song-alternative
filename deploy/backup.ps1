# Windows version of backup.sh. Run from the project folder in PowerShell:
#   .\deploy\backup.ps1
# Schedule it nightly with Task Scheduler (see DEPLOY.md).
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
New-Item -ItemType Directory -Force -Path backups | Out-Null
$file = "backups\chordbook-$(Get-Date -Format 'yyyyMMdd-HHmmss').sql.gz"
# Dump and compress inside the container, then copy the file out. Piping binary data through
# Windows PowerShell 5.1 would corrupt it, and this way no extra tools are needed on Windows.
docker compose exec -T db sh -c "pg_dump -U chordbook -d chordbook --clean --if-exists | gzip > /tmp/chordbook-backup.sql.gz"
if ($LASTEXITCODE -ne 0) { throw "Backup failed" }
docker compose cp db:/tmp/chordbook-backup.sql.gz $file
if ($LASTEXITCODE -ne 0) { throw "Could not copy the backup out of the container" }
docker compose exec -T db rm -f /tmp/chordbook-backup.sql.gz | Out-Null
# Keep the last 30 backups.
Get-ChildItem backups\chordbook-*.sql.gz | Sort-Object LastWriteTime -Descending | Select-Object -Skip 30 | Remove-Item
Write-Host "Saved $file"
