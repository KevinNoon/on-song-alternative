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

## Running on a Windows PC

This works on Windows 10 (22H2) or Windows 11 through Docker Desktop. The PC has to be on and signed in whenever
the band uses the app.

### Install

1. **WSL2:** open PowerShell as Administrator, run `wsl --install`, then restart the PC.
2. **Docker Desktop:** install it from docker.com, and keep "Use WSL 2 based engine" ticked.
   In Settings → General, tick **Start Docker Desktop when you sign in to your computer**.
3. **Git for Windows:** install it, then in PowerShell:
   ```powershell
   cd $HOME
   git clone https://github.com/KevinNoon/on-song-alternative.git
   cd on-song-alternative
   copy .env.example .env
   notepad .env
   ```
   Line endings are handled for you: the repository forces Unix line endings on the files that run in Linux
   containers, and the Docker build repairs `mvnw` if they were changed anyway.
4. Start it: `docker compose up -d --build`. The first build takes a few minutes.
5. In PowerShell **as Administrator**, from the project folder:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\deploy\windows-setup.ps1
   ```
   This script:
   - opens ports 80 and 443 in Windows Firewall for private networks, and warns you if your network is set to Public
   - stops the PC sleeping while it's plugged in
   - prints the PC's LAN address
   - saves `chordbook-root.crt` to your Desktop

### Settings for a home network

- Put the address from step 5 in `.env`: `SITE_ADDRESS=192.168.1.50` and `CADDY_TLS=internal`. Then run
  `docker compose up -d` again.
- In your router, give the PC a **fixed IP**, often called a DHCP reservation. If the address changes, the
  certificate and the home-screen icons stop matching.
- Make sure nothing else on the PC uses ports 80 or 443, such as IIS or Skype's old setting. If `docker compose up`
  says a port is in use, stop that program.

### Trust the certificate on each device

Send `chordbook-root.crt` from the Desktop to each tablet or phone by email, AirDrop or a USB cable. Then follow
**Option B** in section 3 (iPad: install the profile, then turn on full trust; Android: install it as a CA certificate).
You only need to do this once per device.

### Start automatically after a restart

- Docker Desktop starts when you sign in, and the containers start with it (`restart: unless-stopped`).
- Docker Desktop only runs after someone signs in. On a PC dedicated to this, turn on automatic sign-in:
  press Win+R, run `netplwiz`, and untick "Users must enter a user name and password". On Windows 11, if that box is
  missing, first turn off Settings → Accounts → Sign-in options → "For improved security, only allow Windows Hello
  sign-in".
- Windows Update restarts are fine: once the PC signs back in, everything starts again.

### Backups on Windows

```powershell
.\deploy\backup.ps1
```

To run it every night, open Task Scheduler → Create Basic Task → Daily, 3:00 AM → Start a program. Use
`powershell.exe` with the arguments `-ExecutionPolicy Bypass -File "C:\Users\<you>\on-song-alternative\deploy\backup.ps1"`.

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
| Tablets can't connect to a Windows PC | Set the network to Private, then re-run `windows-setup.ps1`. Check that the PC isn't asleep. |
| Logs | `docker compose logs -f app` |
| Health | `https://<SITE_ADDRESS>/actuator/health` |
