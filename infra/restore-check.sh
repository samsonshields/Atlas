#!/bin/sh
# Rehearse recovery without switching the live app or replacing the original database.
set -eu
umask 077
rc() { docker compose -f infra/release.yaml "$@"; }
db() { rc exec -T db "$@"; }
name="atlas_restore_$(date +%s)_$$"
file=".cache/$name.dump"
port=${ATLAS_RESTORE_PORT:-18081}
db pg_dump -U atlas -Fc atlas > "$file"
db createdb -U atlas "$name"
cleanup() {
    if [ -n "${container:-}" ]; then docker stop "$container" >/dev/null; fi
    db dropdb -U atlas "$name"
}
trap cleanup EXIT
db pg_restore -U atlas -d "$name" --exit-on-error --single-transaction < "$file"
container=$(rc run -d --rm --no-deps -e ATLAS_DB_NAME="$name" -p "127.0.0.1:$port:8080" app)
tries=0
until curl -fsS "http://127.0.0.1:$port/api/v1/ready" >/dev/null 2>&1; do
    tries=$((tries+1))
    if [ "$tries" -ge 30 ]; then echo 'Restored API readiness failed' >&2; exit 1; fi
    sleep 1
done
ATLAS_HTTP_PORT="$port" .venv/bin/python infra/smoke.py
echo "Restored into a separate database and checked the app. Backup: $file"
