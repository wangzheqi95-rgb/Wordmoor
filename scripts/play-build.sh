#!/bin/sh
# Stable play version for 小黑 (2026-11-30): a build that does NOT reload while code is being edited.
# The dev server (5273) reloads the page on every code change, which kicked the player back to the start ("閃退").
#   page:        http://127.0.0.1:5280   (vite preview of .play/dist)
#   game server: 127.0.0.1:2568          (no file watching; data in .play/db.json)
# Update the page:  sh scripts/play-build.sh   (the player reloads when told; nothing changes under them)
set -e
cd "$(dirname "$0")/.."
OUT="$PWD/.play/dist"
(cd packages/client && VITE_SERVER_URL=ws://127.0.0.1:2568 npx vite build --outDir "$OUT" --emptyOutDir >/dev/null)
echo "built .play/dist"
