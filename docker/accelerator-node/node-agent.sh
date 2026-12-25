#!/bin/sh
set -eu

apk add --no-cache curl jq >/dev/null 2>&1

API_BASE="${API_BASE_URL%/}"
HEARTBEAT_URL="${API_BASE}/api/nodes/heartbeat"
INTERVAL="${HEARTBEAT_INTERVAL:-20}"

cleanup() {
  echo "[node-agent] Deregistering node ${NODE_ID}..."
  curl -sS -X DELETE "${HEARTBEAT_URL}?id=${NODE_ID}" \
    -H "Authorization: Bearer ${NODE_TOKEN}" \
    --max-time 5 >/dev/null 2>&1 || true
  exit 0
}

trap cleanup INT TERM

build_payload() {
  # Scan available FBNeo game zips (excluding BIOS zips)
  GAMES_JSON="[]"
  if [ -d /roms/mame ]; then
    GAMES_JSON=$(find /roms/mame -maxdepth 1 -type f -iname '*.zip' -exec basename {} .zip \; 2>/dev/null \
      | grep -viE '^(neogeo|pgm|qsound)$' \
      | sort -u \
      | jq -R . | jq -s . || echo '[]')
  fi

  ICE_JSON="[]"
  if [ -n "${TURN_URL:-}" ] && [ -n "${TURN_USER:-}" ] && [ -n "${TURN_PASS:-}" ]; then
    ICE_JSON=$(jq -nc \
      --arg url "$TURN_URL" \
      --arg user "$TURN_USER" \
      --arg pass "$TURN_PASS" \
      '[{urls: $url, username: $user, credential: $pass}]')
  fi

  jq -nc \
    --arg id "$NODE_ID" \
    --arg name "$NODE_NAME" \
    --arg region "$NODE_REGION" \
    --arg wsUrl "$NODE_WS_URL" \
    --arg probeUrl "${NODE_PROBE_URL:-}" \
    --argjson capacity "${NODE_CAPACITY:-8}" \
    --argjson games "$GAMES_JSON" \
    --argjson iceServers "$ICE_JSON" \
    '{
      id: $id,
      name: $name,
      region: $region,
      wsUrl: $wsUrl,
      probeUrl: $probeUrl,
      capacity: $capacity,
      activeRooms: 0,
      games: $games,
      iceServers: $iceServers
    }'
}

echo "[node-agent] Starting heartbeat loop for ${NODE_ID} (${NODE_NAME}) -> ${HEARTBEAT_URL}"

while true; do
  PAYLOAD=$(build_payload)
  HTTP_CODE=$(curl -sS -o /tmp/hb_resp.json -w "%{http_code}" -X POST "$HEARTBEAT_URL" \
    -H "Authorization: Bearer ${NODE_TOKEN}" \
    -H "Content-Type: application/json" \
    -d "$PAYLOAD" \
    --max-time 8 || echo "000")

  if [ "$HTTP_CODE" = "200" ]; then
    echo "[node-agent] $(date -u +%H:%M:%S) OK (${NODE_ID})"
  else
    echo "[node-agent] $(date -u +%H:%M:%S) WARN HTTP=${HTTP_CODE} $(cat /tmp/hb_resp.json 2>/dev/null || true)"
  fi

  sleep "$INTERVAL" &
  wait $!
done
