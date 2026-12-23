# Stegosaurus Tunnel (the `stego` repo)

A toddler tunnel-racing game (a Christmas 2026 gift for Dylan). The tunnels are
living magnetic-tile creatures — a stegosaurus and a four-storey barn (Dylan's name for the centipede toy) —
and he drives the blue car or a train in through the mouth and out the tail. The third
level is an open race track (an ellipse) against four toy horses, which he always wins.
Built of tiles: the levels, the rooster on the barn and the horse statue. Not tiles: the
toys copied from photos (`src/creatures/toys.js`).
The approved plan lives at
`~/.claude/plans/dreamy-snacking-panda-of-98d63bfc-4466-41f1-b126-23bea284b9cb.md`.

## Working here
- Joseph directs and does not read code. Report changes as what he will see,
  with a concrete way to check (a URL to open, what to tap on the phone).
- Feel numbers (speed, boost, steering, camera) all live in `src/config.js`,
  commented in plain language — keep it that way.
- Sister project: `~/projects/vroom` (same tap-to-go controls). Code from it is
  COPIED here, never imported across repos; vroom must stay untouched.

## Privacy
- `references/` holds photos and videos of Dylan and the toys; `recordings/`
  holds raw voice memos. Both are git-ignored and never leave this machine.
- Review pages that embed reference photos stay private.

## Commands
- `npm run dev` — dev server on the LAN (open the printed Network: address on
  the phone). A server started inside Claude's sandbox is NOT reachable from
  the phone.
- `npm run smoke` — headless logic tests (track bounds, boost, checkpoints).
- `npm run check` — everything: smoke plus the real game in a hidden browser
  (about two and a half minutes; it runs its parts side by side and prints one line for each).
- `npm run build` — production build into `dist/`.
- `npm run sounds` — voice memos in `recordings/<cheer|boost|roar|finish, or cow|pig|hen|horse|statue|farmer|rooster|dog-start|dog-end>/` →
  leveled mp3s + `clips.json` in `public/sounds/` (family voices: show Joseph
  the file list before staging any of them).
- npm's default cache is read-only in the sandbox: use
  `npm install --cache "$TMPDIR/npm-cache"`.
