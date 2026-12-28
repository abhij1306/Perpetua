#!/bin/sh
# Copies this folder to a Sprite and restarts its two services. Needs SPRITES_TOKEN, or a proxy that adds it.
# Usage: scripts/deploy.sh SPRITE
set -eu
API="https://api.sprites.dev/v1/sprites/$1"; V='Sprites-Api-Version: 2026-12-01'; J='Content-Type: application/json'
call() { if [ -n "${SPRITES_TOKEN:-}" ]; then curl -fsS -H "Authorization: Bearer $SPRITES_TOKEN" -H "$V" "$@"; else curl -fsS -H "$V" "$@"; fi; }
tar czf /tmp/perpetua.tgz --exclude=data --exclude=.git --exclude=node_modules -C "$(dirname "$0")/.." .
call -X PUT "$API/fs/write?path=/tmp/perpetua.tgz" -H 'Content-Type: application/octet-stream' --data-binary @/tmp/perpetua.tgz > /dev/null
call -X POST "$API/exec" -H "$J" -d '{"argv":["/bin/sh","-lc","mkdir -p /home/sprite/perpetua && cd /home/sprite/perpetua && find . -mindepth 1 -maxdepth 1 ! -name data -exec rm -rf {} + && tar xzf /tmp/perpetua.tgz && chown -R sprite /home/sprite/perpetua; node --version"],"timeout_ms":60000}'
run() { call -X PUT "$API/services/$1" -H "$J" -d "{\"endpoint\":{\"port\":$2,\"protocol\":\"http\"},\"restart\":\"always\",\"process\":{\"argv\":[\"/bin/sh\",\"-lc\",\"exec node server.js\"],\"cwd\":\"/home/sprite/perpetua\",\"env\":{\"DOOR\":\"$3\"}}}" > /dev/null; call -X POST "$API/services/$1/restart" -H "$J" -d '{}' > /dev/null; }
run http 8080 visitors
run desk 3000 owner
