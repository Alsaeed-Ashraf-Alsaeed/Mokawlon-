#!/usr/bin/env bash
# منصة مقاولون — the half of the staging deploy that runs ON THE BOX, from the stack directory
# (/opt/mkstage). deploy-staging.sh ships it and calls one subcommand per step; the same file runs
# against a local directory for a dry run, so what the box does is what was tried first.
#
#   cd /opt/mkstage && bash box.sh <subcommand> [args]
#
# Nothing here touches anything outside this stack: containers are all `mkstage-*`, the compose project
# is `mkstage`, and the only file outside the directory is /etc/caddy/Caddyfile, between its markers.
set -euo pipefail
DIR=$(pwd)
DC() { docker compose -p mkstage -f "$DIR/compose.yml" --env-file "$DIR/.env" --env-file "$DIR/image.env" "$@"; }
get() { grep -m1 "^$1=" "$DIR/.env" | cut -d= -f2-; }
psql_super() { docker exec -i mkstage-db psql -U postgres -d mokawlon -q -v ON_ERROR_STOP=1 "$@"; }

case "${1:?subcommand}" in
  env)  # env <api host> <files host> <site origin> — only the first time; a second run keeps every secret
    if [ -f .env ]; then echo "env: kept (secrets are created once)"; exit 0; fi
    umask 077
    sh gen-env.sh "$2" "$3" "$4" > .env.tmp
    # OTP_SENDER only when the deploy names it: `deploy-staging.sh local` says `log` (a developer's own machine); a server's
    # .env is given its sender by hand, with the gateway's keys (compose.yml requires the line; legal issue 31c).
    for v in DB_PORT STORE_PORT API_PORT OTP_SENDER; do
      if [ -n "${!v:-}" ]; then echo "$v=${!v}" >> .env.tmp; fi
    done
    mv .env.tmp .env
    echo "env: created" ;;

  certs)  # the store speaks TLS inside the stack and behind Caddy, as on the store box
    if [ -f certs/public.crt ]; then echo "certs: kept"; exit 0; fi
    mkdir -p certs
    openssl req -x509 -newkey rsa:2048 -sha256 -days 825 -nodes \
      -keyout certs/private.key -out certs/public.crt -subj "/CN=store" \
      -addext "subjectAltName=DNS:store,DNS:localhost,IP:127.0.0.1" 2>/dev/null
    chmod 644 certs/private.key   # read by the container's own user; a throwaway key on a root-only directory
    echo "certs: created" ;;

  up-data)  # the database and the store, and wait until the database answers over TCP
    DC up -d --wait db store ;;

  wipe-data)  # TEST DATA ONLY: the database and the store's volumes. Secrets, certificate and images stay.
    DC rm -sf api worker db store >/dev/null
    docker volume rm mkstage_db mkstage_store >/dev/null
    echo "wiped: the database and store volumes are gone; the next step rebuilds them" ;;

  roles-exist)
    docker exec mkstage-db psql -U postgres -d mokawlon -tAc "select count(*) from pg_roles where rolname = 'mokawlon_owner'" ;;

  bootstrap)  # bootstrap.sql on stdin, as the superuser
    psql_super ;;

  passwords)  # bootstrap creates the four roles without passwords; safe to repeat
    {
      printf "ALTER ROLE mokawlon_owner  PASSWORD '%s';\n" "$(get PG_OWNER_PASSWORD)"
      printf "ALTER ROLE mokawlon_app    PASSWORD '%s';\n" "$(get PG_APP_PASSWORD)"
      printf "ALTER ROLE mokawlon_worker PASSWORD '%s';\n" "$(get PG_WORKER_PASSWORD)"
      printf "ALTER ROLE mokawlon_ro     PASSWORD '%s';\n" "$(get PG_RO_PASSWORD)"
    } | psql_super ;;

  store-buckets)  # backend/infra/scripts/store-buckets.sh on stdin — the same lines the store box runs
    for _ in $(seq 1 60); do
      curl -fsk "https://127.0.0.1:${STORE_PORT:-9000}/minio/health/live" >/dev/null 2>&1 && break
      sleep 1
    done
    docker exec mkstage-store mc alias set local https://127.0.0.1:9000 "$(get STORE_ROOT_USER)" "$(get STORE_ROOT_PASSWORD)" --insecure >/dev/null
    docker exec -i -e STORE_API_SECRET="$(get STORE_API_SECRET)" mkstage-store sh -s -- local --insecure
    echo "buckets: $(docker exec mkstage-store mc ls --insecure local | awk '{print $NF}' | tr '\n' ' ')" ;;

  secret)  get "$2" ;;

  countries)
    docker exec mkstage-db psql -U mokawlon_owner -d mokawlon -tAc "select count(*) from countries" ;;

  last-migration)  # "<count> <last name>", from the box's own pgmigrations table
    docker exec mkstage-db psql -U mokawlon_owner -d mokawlon -tAc "select count(*) || ' ' || max(name) from pgmigrations" ;;

  hook)  # after-migrate.sql on stdin: ONE transaction (-1), and not quiet, so the deploy log shows what it did. The moderators the owner
         # named are MODERATOR_PHONES in .env (comma separated, no spaces), handed to psql as a STARTUP OPTION (PGOPTIONS) that
         # after-migrate.sql reads with current_setting('mokawlon.moderator_phones'): no number is in git, and an absent line lists nobody.
         # The platform account (S3) is PLATFORM_PHONES, handed in the same way as mokawlon.platform_phones; an absent line marks nobody.
    docker exec -i -e PGOPTIONS="-c mokawlon.moderator_phones=$(get MODERATOR_PHONES | tr -d ' \r') -c mokawlon.platform_phones=$(get PLATFORM_PHONES | tr -d ' \r')" mkstage-db psql -U mokawlon_owner -d mokawlon -v ON_ERROR_STOP=1 -1 ;;

  authority-lookup)  # legal issue 8 (migration 0560; docs/REGA_INFORMATION_REQUESTS.md): what REGA asked about one advertiser, as a report.
                     #   bash box.sh authority-lookup '<REGA reference>' '<who handles it>' <phone|ad_licence|fal|ad|account> '<value>'
                     # The lookup runs as the owner role over the database container's socket (no password on a command line); the
                     # four values reach it as psql variables, which :'v' quotes, so nothing typed becomes SQL. The database logs the
                     # lookup (authority_requests) in the same statement. The record then goes to the API container, whose
                     # NID_ENC_KEY opens the ID number; the report is stdout, so `> file` on the Mac keeps it there and nowhere here.
    [ $# -eq 5 ] || { echo "usage: bash box.sh authority-lookup '<REGA reference>' '<who handles it>' <phone|ad_licence|fal|ad|account> '<value>'" >&2; exit 2; }
    printf '%s\n' "SELECT authority_lookup(:'kind', :'value', :'ref', :'by');" \
      | docker exec -i mkstage-db psql -U mokawlon_owner -d mokawlon -X -q -tA -v ON_ERROR_STOP=1 \
          -v ref="$2" -v by="$3" -v kind="$4" -v value="$5" \
      | DC exec -T api node src/authority-report.ts ;;

  seed)  # SQL on stdin, as the owner role (the reference seed)
    docker exec -i mkstage-db psql -U mokawlon_owner -d mokawlon -q -v ON_ERROR_STOP=1 ;;

  seed-sum)  # the git blob id of the reference seed this database was last given (empty when never recorded)
    cat "$DIR/seed.sum" 2>/dev/null || true ;;

  seed-sum-set)  # seed-sum-set <git blob id>: recorded after the seed ran, so the next deploy re-runs it only when the file changed
    [[ "${2:-}" =~ ^[0-9a-f]{40}$ ]] || { echo "seed-sum-set: a 40-character git blob id" >&2; exit 2; }
    printf '%s\n' "$2" > "$DIR/seed.sum" ;;

  up-app)  # (re)creates the API, the worker and the nightly copy only if their image or settings changed
    # The copies' directory: root only, made before the service that writes into it (its mount never creates it).
    mkdir -p backups && chmod 700 backups
    DC up -d api worker backup ;;

  backups)  # the copies kept, newest last, and the copy service's last lines (legal issue 31a)
    if ls backups/mokawlon-*.dump >/dev/null 2>&1; then ls -l backups/mokawlon-*.dump | awk '{print $5, $9}'; else echo "backups: none kept yet"; fi
    docker logs --tail 3 mkstage-backup 2>&1 || true ;;

  backup-check)  # restores the newest copy into a scratch database, compares every table's rows with the live one, drops it
    # A COPY OF THIS SCHEMA DOES NOT RESTORE AS MADE (found by this check, 12 Dec 2026). pg_restore empties search_path,
    # and some SQL functions call others by bare name (verification_digits calls ar_digits; a generated column inlines it),
    # so the restore stops at the first table that uses one. The copy is complete; the RESTORE must run with search_path
    # 'public', which is the one line rewritten below (pg_restore writes that set_config once, at the top). Restoring for
    # real is this same pipe into a fresh database (backend/staging/README.md, «Database copy»). docs/LESSONS.md, 12 Dec.
    f=$(ls -1 backups 2>/dev/null | grep -E '^mokawlon-[0-9]{8}T[0-9]{6}Z\.dump$' | sort | tail -1 || true)
    [ -n "$f" ] || { echo "backup-check: no copy kept yet" >&2; exit 1; }
    chk=mokawlon_restore_check
    drop() { docker exec mkstage-db psql -U postgres -d postgres -q -c "DROP DATABASE IF EXISTS $chk" >/dev/null 2>&1 || true; }
    drop
    docker exec mkstage-db psql -U postgres -d postgres -q -v ON_ERROR_STOP=1 -c "CREATE DATABASE $chk"
    if ! docker exec -i mkstage-db pg_restore -f - < "backups/$f" \
         | sed "s/^SELECT pg_catalog.set_config('search_path', '', false);\$/SELECT pg_catalog.set_config('search_path', 'public', false);/" \
         | docker exec -i mkstage-db psql -U postgres -d "$chk" -q -X -v ON_ERROR_STOP=1 >/dev/null; then
      drop; echo "backup-check: $f did NOT restore" >&2; exit 1
    fi
    # Every table's exact row count, as the superuser (row security would hide rows from any other role).
    rows="select c.relname || '=' || (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text
            from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1"
    docker exec mkstage-db psql -U postgres -d "$chk" -tAX -c "$rows" > backup-check.copy
    docker exec mkstage-db psql -U postgres -d mokawlon -tAX -c "$rows" > backup-check.live
    drop
    echo "backup-check: $f restored: $(wc -l < backup-check.copy | tr -d ' ') tables; the live database has $(wc -l < backup-check.live | tr -d ' ')"
    if cmp -s backup-check.copy backup-check.live; then
      echo "backup-check: every table has the same number of rows as the live database"
    else
      echo "backup-check: tables whose rows changed since the copy was made (copy, then live):"
      diff backup-check.copy backup-check.live | grep '^[<>]' | head -40 || true
    fi
    rm -f backup-check.copy backup-check.live
    echo "backup-check: scratch database dropped" ;;

  rollback)  # back to the image the previous deploy ran
    [ -f image.env.prev ] || { echo "no previous image recorded" >&2; exit 1; }
    cp image.env.prev image.env
    DC up -d api worker ;;

  wait-api)
    for _ in $(seq 1 60); do
      if curl -fsS "http://127.0.0.1:${API_PORT:-3001}/health"; then echo; exit 0; fi
      sleep 1
    done
    echo "api: no healthy answer in 60s" >&2
    docker logs --tail 30 mkstage-api >&2 || true
    exit 1 ;;

  caddy-install)  # caddy-snippet beside this file → /etc/caddy/Caddyfile, between markers, validated first
    F=/etc/caddy/Caddyfile
    [ -f "$F.pre-mkstage" ] || cp -p "$F" "$F.pre-mkstage"
    nb=$(grep -c '^# BEGIN mkstage' "$F" || true); ne=$(grep -c '^# END mkstage' "$F" || true)
    if [ "$nb" != "$ne" ] || [ "$nb" -gt 1 ]; then
      echo "caddy: the mkstage markers in $F are unbalanced (BEGIN=$nb END=$ne); NOTHING was changed — fix the file by hand" >&2; exit 1
    fi
    if [ "$nb" = 1 ] && [ "$(grep -n '^# BEGIN mkstage' "$F" | cut -d: -f1)" -gt "$(grep -n '^# END mkstage' "$F" | cut -d: -f1)" ]; then
      echo "caddy: END comes before BEGIN in $F; NOTHING was changed" >&2; exit 1
    fi
    awk '/^# BEGIN mkstage/{skip=1} !skip{a[++n]=$0} /^# END mkstage/{skip=0}
         END{while(n>0 && a[n]=="") n--; for(i=1;i<=n;i++) print a[i]}' "$F" > "$DIR/Caddyfile.rest"
    { cat "$DIR/Caddyfile.rest"; echo; echo "# BEGIN mkstage (backend/staging/deploy-staging.sh owns everything down to the END marker)"
      cat "$DIR/caddy-snippet"; echo "# END mkstage"; } > "$DIR/Caddyfile.next"
    if cmp -s "$DIR/Caddyfile.next" "$F"; then echo "caddy: unchanged"; exit 0; fi
    if ! caddy validate --config "$DIR/Caddyfile.next" --adapter caddyfile >/dev/null 2>"$DIR/caddy-validate.err"; then
      echo "caddy: the new config does not validate; NOTHING was changed" >&2
      cat "$DIR/caddy-validate.err" >&2
      exit 1
    fi
    cp -p "$F" "$F.last-mkstage"   # the freshest copy; Caddyfile.pre-mkstage is only the first run's
    install -m "$(stat -c %a "$F")" -o "$(stat -c %U "$F")" -g "$(stat -c %G "$F")" "$DIR/Caddyfile.next" "$F"
    systemctl reload caddy
    echo "caddy: reloaded" ;;

  status)  DC ps ;;

  *) echo "unknown subcommand: $1" >&2; exit 2 ;;
esac
