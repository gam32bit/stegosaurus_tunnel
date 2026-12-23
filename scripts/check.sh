#!/bin/bash
# Every check at once, side by side: the driving rules (smoke), then the real game
# in a browser with no window. Starts its own server and stops it again; takes
# about a minute and a half. Prints a line per check, and anything that failed.
#   bash scripts/check.sh            (or: npm run check)
# Stills of every screen land in the folder it names at the end.
cd "$(dirname "$0")/.." || exit 1
OUT=$(mktemp -d "${TMPDIR:-/tmp}/stego-check-XXXXXX")
mkdir -p "$OUT"/{countdown,replay,intro,flow,barn}
export HOME=$OUT XDG_CONFIG_HOME=$OUT # (the browser wants somewhere of its own to write)
node node_modules/vite/bin/vite.js --port 5199 --strictPort > "$OUT/server.txt" 2>&1 & SERVER=$!
trap 'kill $SERVER 2>/dev/null; wait $SERVER 2>/dev/null' EXIT
for _ in $(seq 60); do curl -s -o /dev/null http://localhost:5199/ && break; sleep 0.25; done
if ! kill -0 $SERVER 2>/dev/null; then echo "the server didn't start:"; cat "$OUT/server.txt"; exit 1; fi

run() { local name=$1 t=$SECONDS; shift; "$@" > "$OUT/$name.txt" 2>&1; echo $? > "$OUT/$name.exit"; echo $((SECONDS - t)) > "$OUT/$name.secs"; }
S=scripts/stills
# (in waves: with every browser open at once they starve each other, and the
# checks that go by real time — sounds, page animations — start to fail for nothing)
run smoke node scripts/smoke.mjs &          P=($!)
run smoke-barn node scripts/smoke-barn.mjs & P+=($!)
run flow-upright node $S/flow.mjs "$OUT/flow" upright &   P+=($!)
run flow-sideways node $S/flow.mjs "$OUT/flow" sideways & P+=($!)
run intro node $S/intro.mjs "$OUT/intro" &   P+=($!)
run replay node $S/replay.mjs "$OUT/replay" & P+=($!)
run countdown node $S/countdown.mjs "$OUT/countdown" & P+=($!)
wait "${P[@]}"
run barn node $S/barn.mjs "$OUT/barn" &      P=($!)
run perf node $S/perf.mjs &                  P+=($!)
run engines node $S/sound.mjs 3,5 &          P+=($!)
run songs node $S/sound.mjs 7,8,9 &          P+=($!)
wait "${P[@]}"
run chugs node $S/sound.mjs 6 # (counts a train's chugs in real time: it needs the computer to itself)

BAD=0
# (replay only prints what happened, ride by ride: it's fine if the page had no errors)
grep -q 'errors: none' "$OUT/replay.txt" || echo 1 > "$OUT/replay.exit"
for name in smoke smoke-barn flow-upright flow-sideways barn intro countdown replay perf engines chugs songs; do
  N=$(grep -c PASS "$OUT/$name.txt"); [ "$N" = 0 ] && N="no errors" || N="$N passed"
  if [ "$(cat "$OUT/$name.exit")" = 0 ]; then echo "ok      $name  ($N, $(cat "$OUT/$name.secs") s)"
  else BAD=1; echo "FAILED  $name"; grep -h "FAIL\|ERR" "$OUT/$name.txt" || tail -n 5 "$OUT/$name.txt"; fi
done
echo "details and stills: $OUT"
exit $BAD
