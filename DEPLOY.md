# Deploying Chordbook

Everything runs with Docker Compose: the app, Postgres, and Caddy, which provides HTTPS. HTTPS matters
because browsers only allow the offline app (service worker) and screen wake-lock on secure sites.

## 1. What you need

- A machine that stays on: a home server, NAS, Raspberry Pi 4/5 (64-bit), or a small VPS (1 GB RAM is enough).
- Docker with the Compose plugin.

## 2. Install

```bash
git clone https://github.com/KevinNoon/on-song-alternative.git
cd on-song-alternative
cp .env.example .env
nano .env            # fill in SITE_ADDRESS, CADDY_TLS, DB_PASSWORD, ADMIN_PASSWORD
docker compose up -d --build
```

Open `https://<SITE_ADDRESS>`, sign in as `admin` with `ADMIN_PASSWORD`, then change the password under **Account**.
Invite the band from **Users → Create invite link**.

## 3. Choose how HTTPS works

### Option A: a domain name (easiest for devices)

Point a DNS record (e.g. `chords.example.com`) at the server and forward ports 80 and 443 to it, then set:

```
SITE_ADDRESS=chords.example.com
CADDY_TLS=you@example.com
```

Caddy gets and renews a free Let's Encrypt certificate. Every iPad and Android phone trusts it with no setup.

### Option B: home network only

```
SITE_ADDRESS=192.168.1.50      # the server's LAN IP, or a name like chordbook.lan
CADDY_TLS=internal
```

Caddy makes its own certificate. Each device must trust Caddy's root certificate once:

1. Copy it off the server:
   `docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./chordbook-root.crt`
2. **iPad / iPhone:** AirDrop or email the file, open it, then go to Settings → General → VPN & Device Management to
   install the profile. After that, turn it on under Settings → General → About → Certificate Trust Settings.
3. **Android:** Settings → Security → Encryption & credentials → Install a certificate → CA certificate, and pick the file.

> Tip: if the band already uses Tailscale, `tailscale cert` gives you a trusted certificate without opening ports.

## Recommended: an Ubuntu Server VM (on a Windows PC or anywhere)

Linux is the better host for an always-on server. Docker runs natively, it starts without anyone signing in, and
updates rarely need a restart. A VM on the Windows PC works well.

### 1. Create the VM

- **Ubuntu Server 26.04 LTS** ISO (24.04 LTS also works). Give the VM 2 CPUs, 2 GB RAM and a 20 GB disk.
- **Networking must be bridged,** so the VM gets its own address on your home network and tablets can reach it:
  - *Hyper-V:* Virtual Switch Manager → New **External** switch on your Wi-Fi/Ethernet adapter → attach the VM to it.
  - *VirtualBox:* VM Settings → Network → Attached to: **Bridged Adapter**.
  - (The default NAT/"Default Switch" setup hides the VM from the rest of the network, so avoid it.)
- During install, tick **Install OpenSSH server**.

### 2. Inside the VM

```bash
# Docker (official install script) and let your user run it
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && newgrp docker

# Firewall: SSH + web
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw --force enable

# The app
git clone https://github.com/KevinNoon/on-song-alternative.git
cd on-song-alternative
cp .env.example .env
ip -4 addr show scope global | grep inet      # the VM's LAN address
nano .env                                      # SITE_ADDRESS=<that address>, CADDY_TLS=internal, passwords
docker compose up -d --build

# Certificate for the tablets (copy it off with scp, or just email it)
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ~/chordbook-root.crt
```

From Windows you can pull the certificate across with `scp <user>@<vm-address>:chordbook-root.crt .`, then
install it on each device (section 3, Option B).

- **Fixed address:** set up a DHCP reservation for the VM in your router, so the address doesn't change.
- **Nightly backups:** `crontab -e`, then add `0 3 * * * cd ~/on-song-alternative && ./deploy/backup.sh`.

### 3. Start automatically

- **Inside the VM:** nothing to do. Docker starts on boot and the containers come back (`restart: unless-stopped`).
- **The VM itself, when Windows restarts:**
  - *Hyper-V:* VM Settings → Automatic Start Action → **Always start this virtual machine automatically**. This
    works before anyone signs in to Windows.
  - *VirtualBox:* in Task Scheduler, create a task that runs **at startup** (tick "Run whether user is logged on or not"):
    `"C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" startvm "Chordbook" --type headless`
- **Keep the PC awake:** Settings → System → Power → set Sleep to **Never** while plugged in.

## Alternative: directly on Windows (Docker Desktop)

This works too, but Docker Desktop only runs while someone is signed in to Windows.

1. `wsl --install` (as Administrator), restart, then install Docker Desktop with the WSL 2 engine and tick
   **Start Docker Desktop when you sign in**.
2. Clone the repo, `copy .env.example .env`, edit it, then run `docker compose up -d --build`. Line endings are
   handled by `.gitattributes`, and the build fixes `mvnw` anyway.
3. As Administrator: `powershell -ExecutionPolicy Bypass -File .\deploy\windows-setup.ps1`. It opens the firewall
   for private networks, stops sleep, prints the LAN IP and puts `chordbook-root.crt` on the Desktop.
4. For a dedicated PC, turn on auto sign-in (`netplwiz`) so the app returns after Windows Update restarts.
   Backups: `.\deploy\backup.ps1`, which you can schedule in Task Scheduler.

## 4. Put it on the home screen

- **iPad/iPhone (Safari):** Share → Add to Home Screen.
- **Android (Chrome):** ⋮ → Add to Home screen / Install app.

It then opens full-screen like an app, with no sideloading.

## 5. Updating

```bash
git pull
docker compose up -d --build
```

Database changes are applied automatically on start (Flyway).

## 6. Backups

```bash
./deploy/backup.sh                       # writes backups/chordbook-<date>.sql.gz, keeps the last 30
```

Schedule it with cron (see the script header). To restore (on Windows use `docker compose cp` to copy the file into the `db` container first, or run this
from Git Bash):

```bash
gunzip -c backups/chordbook-YYYYMMDD-HHMMSS.sql.gz | docker compose exec -T db psql -U chordbook -d chordbook
```

## 7. Troubleshooting

| Symptom | Fix |
|---|---|
| Browser warns about the certificate | Option B: install the root certificate on that device (step 3). |
| Forgot the admin password | Another leader can reset it on the Users page. If there is no other leader: `docker compose exec db psql -U chordbook -c "delete from app_user"`, then restart. The admin account is recreated from `.env`. Songs and setlists are kept, but every user account and personal setting is removed, so re-invite the band. |
| Tablets can't reach the VM | The VM's network must be **bridged** (or a Hyper-V **External** switch). Check `sudo ufw status` and that the host PC isn't asleep. |
| Tablets can't reach Docker Desktop on Windows | Set the network to Private, then re-run `windows-setup.ps1`. |
| Logs | `docker compose logs -f app` |
| Health | `https://<SITE_ADDRESS>/actuator/health` |
