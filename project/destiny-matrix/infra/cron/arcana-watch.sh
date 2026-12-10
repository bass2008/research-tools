#!/usr/bin/env bash
# Runs on the host: a container that is down or unhealthy cannot report itself, and docker restarts
# neither an unhealthy one nor tells anybody. Hawk hears of it, at most once an hour per service.
set -u
COMPOSE=${ARCANA_COMPOSE:-/srv/arcana/docker-compose.yml}
STATE=${ARCANA_WATCH_STATE:-/var/lib/arcana-watch}
LOG=${ARCANA_WATCH_LOG:-/var/log/arcana-watch.log}
mkdir -p "$STATE"
DSN=$(grep -m1 -o 'ERRORS_DSN: "[^"]*"' "$COMPOSE" | cut -d'"' -f2)

report() {
  local service=$1 problem=$2 stamp key host project id now
  now=$(date -u +%s)
  echo "$(date -u '+%F %T') $service: $problem" >> "$LOG"
  [ -f "$STATE/$service" ] && [ $((now - $(stat -c %Y "$STATE/$service"))) -lt 3600 ] && return
  [ -n "$DSN" ] || return
  key=${DSN#https://}; key=${key%%@*}
  host=${DSN#*@}; project=${host#*/}; host=${host%%/*}
  id=$(cat /proc/sys/kernel/random/uuid | tr -d -)
  stamp=$(date -u +%FT%TZ)
  printf '%s\n%s\n%s\n' \
    "{\"event_id\":\"$id\",\"sent_at\":\"$stamp\"}" '{"type":"event"}' \
    "{\"event_id\":\"$id\",\"timestamp\":$now,\"platform\":\"other\",\"level\":\"error\",\"environment\":\"host\",\"tags\":{\"app\":\"arcana-host\",\"kind\":\"server.container\"},\"exception\":{\"values\":[{\"type\":\"ArcanaServerFailure\",\"value\":\"server.container: $service $problem\"}]}}" \
    | curl -s --fail -m 10 -o /dev/null -X POST "https://$host/api/${project:-0}/envelope/" \
        -H 'Content-Type: application/x-sentry-envelope' \
        -H "X-Sentry-Auth: Sentry sentry_version=7, sentry_key=$key, sentry_client=arcana-host/1.0" --data-binary @- \
    && touch "$STATE/$service" \
    || echo "$(date -u '+%F %T') Hawk не принял событие о $service: повтор через 5 минут" >> "$LOG"
}

for service in api web browser; do
  id=$(docker compose -f "$COMPOSE" ps -q "$service" 2>/dev/null)
  if [ -z "$id" ]; then report "$service" "не запущен"; continue; fi
  state=$(docker inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$id" 2>/dev/null)
  case "$state" in
    "running healthy"|"running starting"|"running ") ;;
    *) report "$service" "${state:-не отвечает docker}" ;;
  esac
done
