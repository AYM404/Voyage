#!/usr/bin/env bash
# Run under Xvfb. The test never installs into the host or uses the user's database.
set -euo pipefail
assets=$(realpath "${1:-artifacts/linux}")
scratch=$(mktemp -d)
dpkg-deb -x "$assets"/Voyage_*_amd64.deb "$scratch/deb"
test "$(dpkg-deb -f "$assets"/Voyage_*_amd64.deb Architecture)" = amd64
for executable in "$scratch/deb/usr/bin/voyage" "$assets"/Voyage_*_amd64.AppImage; do
  export HOME=$(mktemp -d "$scratch/profile.XXXXXX")
  export XDG_DATA_HOME="$HOME/data" XDG_CONFIG_HOME="$HOME/config" XDG_CACHE_HOME="$HOME/cache"
  export APPIMAGE_EXTRACT_AND_RUN=1 GDK_BACKEND=x11
  chmod +x "$executable"
  "$executable" > "$HOME/launch.log" 2>&1 &
  pid=$!
  trap 'kill "$pid" 2>/dev/null || true' EXIT
  db="$XDG_DATA_HOME/org.voyage.desktop/voyage.sqlite"
  for attempt in {1..75}; do
    if [[ -s "$db" ]] && xdotool search --onlyvisible --name '^Voyage$' >/dev/null; then break; fi
    kill -0 "$pid" 2>/dev/null || { cat "$HOME/launch.log"; exit 1; }
    sleep 1
  done
  [[ -s "$db" ]] || { cat "$HOME/launch.log"; exit 1; }
  window=$(xdotool search --onlyvisible --name '^Voyage$' | head -1)
  xdotool windowfocus "$window"
  # Wait for the React setup screen, then activate Skip setup by keyboard.
  sleep 2
  xdotool key Tab Return
  python3 - "$db" <<'PY'
import json, sqlite3, sys, time
with sqlite3.connect(sys.argv[1]) as db:
    for _ in range(100):
        row = db.execute("SELECT data FROM workspace WHERE id=1").fetchone()
        if row:
            saved = json.loads(row[0])
            assert saved["preferences"]["ready"] and saved["runs"] == []
            break
        time.sleep(0.1)
    else:
        raise SystemExit("Setup did not persist in SQLite")
PY
  kill "$pid"
  wait "$pid" || true
  trap - EXIT
  echo "Launch, keyboard setup and SQLite passed for $(basename "$executable")"
done
