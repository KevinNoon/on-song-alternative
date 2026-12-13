#!/usr/bin/env sh
# Nightly backup of the Chordbook database. Run from the project folder, e.g. via cron:
#   0 3 * * * cd /opt/on-song-alternative && ./deploy/backup.sh
set -eu
mkdir -p backups
file="backups/chordbook-$(date +%Y%m%d-%H%M%S).sql.gz"
docker compose exec -T db pg_dump -U chordbook -d chordbook --clean --if-exists | gzip > "$file"
# Keep the last 30 backups.
ls -1t backups/chordbook-*.sql.gz | tail -n +31 | xargs -r rm --
echo "Saved $file"
