#!/usr/bin/env bash
# Απομονωμένη τοπική Postgres 17.6 ΜΟΝΟ για δοκιμές (127.0.0.1:54329) — καμία σχέση με τη live βάση του Hyperadar.
# Χρειάζεται: npm i (μέσα στο scripts/pg) embedded-postgres@17.6.0-beta.15 pg
set -e
cd "$(dirname "$0")"
[ -d node_modules/@embedded-postgres/linux-x64 ] || npm i --no-save embedded-postgres@17.6.0-beta.15 pg >/dev/null
BIN="$PWD/node_modules/@embedded-postgres/linux-x64/native/bin"
DATA=/tmp/hpg/data
mkdir -p /tmp/hpg && chmod 777 /tmp/hpg
id postgres >/dev/null 2>&1 || useradd -r postgres
if [ ! -f "$DATA/PG_VERSION" ]; then su postgres -s /bin/bash -c "$BIN/initdb -D $DATA -U postgres >/dev/null"; fi
su postgres -s /bin/bash -c "$BIN/pg_ctl -D $DATA -l /tmp/hpg/log -o '-p 54329 -k /tmp/hpg' status >/dev/null 2>&1 || $BIN/pg_ctl -D $DATA -l /tmp/hpg/log -o '-p 54329 -k /tmp/hpg' start >/dev/null"
echo "τοπική Postgres έτοιμη στο 127.0.0.1:54329"
