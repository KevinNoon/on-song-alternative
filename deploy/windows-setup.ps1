# One-time Windows setup for the Chordbook server. Run in PowerShell **as Administrator**
# from the project folder, after `docker compose up -d --build` has started once:
#   powershell -ExecutionPolicy Bypass -File .\deploy\windows-setup.ps1
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

Write-Host "1. Allowing ports 80 and 443 through Windows Firewall (home/private networks only)..."
foreach ($port in 80, 443) {
    $name = "Chordbook HTTPS $port"
    if (-not (Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue)) {
        New-NetFirewallRule -DisplayName $name -Direction Inbound -Protocol TCP -LocalPort $port -Action Allow -Profile Private | Out-Null
    }
}
$publicNets = Get-NetConnectionProfile | Where-Object NetworkCategory -eq 'Public'
if ($publicNets) {
    Write-Warning "Your network '$($publicNets[0].Name)' is set to Public, so tablets can't connect."
    Write-Warning "Fix: Settings > Network & internet > (your connection) > Network profile type > Private."
}

Write-Host "2. Stopping the PC from sleeping while plugged in..."
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0

Write-Host "3. This PC's network address(es):"
Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.PrefixOrigin -in 'Dhcp', 'Manual' -and $_.IPAddress -notlike '169.254*' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Loopback' } |
    ForEach-Object { Write-Host "   $($_.IPAddress)  ($($_.InterfaceAlias))" }
Write-Host "   Put this address in .env as SITE_ADDRESS, then run: docker compose up -d"

Write-Host "4. Saving the certificate for your tablets and phones..."
$cert = Join-Path ([Environment]::GetFolderPath('Desktop')) 'chordbook-root.crt'
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt $cert 2>$null
if ($LASTEXITCODE -eq 0) {
    Write-Host "   Saved to $cert. Send it to each iPad/Android device (see DEPLOY.md)."
} else {
    Write-Warning "   Certificate not found yet. Open https://<SITE_ADDRESS> once in a browser, then re-run this script."
}
Write-Host "Done."
