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

Schedule it with cron (see the script header). To restore:

```bash
gunzip -c backups/chordbook-YYYYMMDD-HHMMSS.sql.gz | docker compose exec -T db psql -U chordbook -d chordbook
```

## 7. Troubleshooting

| Symptom | Fix |
|---|---|
| Browser warns about the certificate | Option B: install the root certificate on that device (step 3). |
| Forgot the admin password | Another leader can reset it on the Users page. If there is no other leader: `docker compose exec db psql -U chordbook -c "delete from app_user"`, then restart. The admin account is recreated from `.env`. Songs and setlists are kept, but every user account and personal setting is removed, so re-invite the band. |
| Logs | `docker compose logs -f app` |
| Health | `https://<SITE_ADDRESS>/actuator/health` |
