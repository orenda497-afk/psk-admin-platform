#!/bin/bash
# Usage: ci-fresh-db.sh <database> <chain file> [<chain file> ...]
# Builds a brand-new database with the fixtures and the given SQL files (no test data), so a
# concurrency test never depends on, or is disturbed by, what the SQL test suites left behind.
# Needs PG* env vars pointing at a server where the caller may create databases. Roles are cluster-wide, so
# the fixtures must already have been applied once on this server (the SQL test step does that); "create role" lines are skipped here.
set -eu
S="$(cd "$(dirname "$0")" && pwd)"
DB="$1"; shift
psql -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB" -c "create database $DB"
export PGDATABASE="$DB"
sed '/^create role /d' "$S/fixture.sql" | psql -v ON_ERROR_STOP=1 -q >/dev/null
sed '/^create role /d' "$S/digital-auth.fixture.sql" | psql -v ON_ERROR_STOP=1 -q >/dev/null
args=(); for f in "$@"; do args+=(-f "$S/$f"); done
psql -v ON_ERROR_STOP=1 -q "${args[@]}" >/dev/null
echo "fresh database $DB ready"
