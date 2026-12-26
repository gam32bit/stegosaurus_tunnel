#!/bin/bash
# Every check at once, side by side: the driving rules (smoke), then the real game
# in a browser with no window. Starts its own server and stops it again; takes
# about three and a half minutes. Prints a line per check, and anything that failed.
#   bash scripts/check.sh            (or: npm run check)
# Stills of every screen land in the folder it names at the end.
cd "$(dirname "$0")/.." || exit 1
OUT=$(mktemp -d "${TMPDIR:-/tmp}/stego-check-XXXXXX")
mkdir -p "$OUT"/{countdown,replay,intro,flow,barn,track,racers}
export HOME=$OUT XDG_CONFIG_HOME=$OUT # (the browser wants somewhere of its own to write)
node node_modules/vite/bin/vite.js --port 5199 --strictPort > "$OUT/server.txt" 2>&1 & SERVER=$!
trap 'kill $SERVER 2>/dev/null; wait $SERVER 2>/dev/null' EXIT
for _ in $(seq 60); do curl -s -o /dev/null http://localhost:5199/ && break; sleep 0.25; done
if ! kill -0 $SERVER 2>/dev/null; then echo "the server didn't start:"; cat "$OUT/server.txt"; exit 1; fi

run() { local name=$1 t=$SECONDS; shift; "$@" > "$OUT/$name.txt" 2>&1; echo $? > "$OUT/$name.exit"; echo $((SECONDS - t)) > "$OUT/$name.secs"; }
S=scripts/stills
# At most three at once: each opens a browser that takes about half a gigabyte, and
# with more than that they crowd each other out (slower, not faster; the checks that go
# by real time start to fail for nothing; and the computer can run out of memory).
queue() { while [ "$(jobs -rp | wc -l)" -gt 3 ]; do wait -n; done; run "$@" & } # (the server is a job too)
queue smoke node scripts/smoke.mjs
queue smoke-barn node scripts/smoke-barn.mjs
queue smoke-track node scripts/smoke-track.mjs
queue smoke-rivals node scripts/smoke-rivals.mjs
for way in upright sideways; do queue flow-$way node $S/flow.mjs "$OUT/flow" $way; done
queue engines node $S/sound.mjs 3,5
queue songs node $S/sound.mjs 7
queue voices node $S/sound.mjs 8,9
queue recordings node $S/sound.mjs 10
queue intro node $S/intro.mjs "$OUT/intro"
queue countdown node $S/countdown.mjs "$OUT/countdown"
queue replay node $S/replay.mjs "$OUT/replay"
for way in upright sideways computer others; do queue racers-$way node $S/racers.mjs "$OUT/racers" $way; done
for way in upright sideways; do
  queue track-$way node $S/track.mjs "$OUT/track" $way
  queue barn-$way node $S/barn.mjs "$OUT/barn" $way
done
queue perf-levels node $S/perf.mjs levels
queue perf-rides node $S/perf.mjs rides
while [ "$(jobs -rp | wc -l)" -gt 1 ]; do wait -n; done # (all but the server)
run chugs node $S/sound.mjs 6 # (counts a train's chugs in real time: it needs the computer to itself)

BAD=0
# (replay only prints what happened, ride by ride: it's fine if the page had no errors)
grep -q 'errors: none' "$OUT/replay.txt" || echo 1 > "$OUT/replay.exit"
for name in smoke smoke-barn smoke-track smoke-rivals {flow,track,barn}-{upright,sideways} racers-{upright,sideways,computer,others} intro countdown replay perf-{rides,levels} engines chugs songs voices recordings; do
  N=$(grep -c PASS "$OUT/$name.txt"); [ "$N" = 0 ] && N="no errors" || N="$N passed"
  if [ "$(cat "$OUT/$name.exit")" = 0 ]; then echo "ok      $name  ($N, $(cat "$OUT/$name.secs") s)"
  else BAD=1; echo "FAILED  $name"; grep -h "FAIL\|ERR" "$OUT/$name.txt" || tail -n 5 "$OUT/$name.txt"; fi
done
echo "details and stills: $OUT"
exit $BAD
