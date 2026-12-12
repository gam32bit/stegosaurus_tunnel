# Devlog

## Now
_Updated 2026-12-12_

- **Works:** the whole stegosaurus ride in a phone browser, in the blue car.
  Tap to go, tap a side to steer. Glowing gates and smash walls alternate,
  and a rainbow pad appears after three for a boost. The car goes out the tail
  to tile confetti and a ride-again button. Replaying resets cleanly.
- **Half-done:** not yet played on a real phone, so smoothness, the
  synthesized stand-in sounds and the touch feel are all unchecked.
  The creature is small on screen at the finish, and the head doesn't
  move yet (both come in phase 3).
- **Open decision:** a ride takes 25–40 s, not the planned 60–90 s.
  The suggestion is to keep it until we've watched Dylan play.
- **Next:** (1) Joseph plays it on the phone with Dylan (`npm run dev`, then
  `?debug` for the frame rate) and decides on ride length. (2) Phase 2,
  ~Dec 17: the train, the pick-a-vehicle screen and the studio page.
  (3) Voice recordings into `recordings/` whenever they're ready.

## 2026-12-12 — project started
A Christmas game for Dylan, built from the magnetic-tile tunnels he and Joseph
make: the creatures are alive (roar, lower their heads), and he drives the blue
car or the train through them with vroom's tap-to-go controls. Decisions so far:
solo ride, plain dark floor, checkpoints alternating glowing gates and
smash-through walls, a rainbow boost pad after every 3. Phase 1 (target Dec 15)
is the stegosaurus ride with the blue car — the feel checkpoint.

## 2026-12-12 — phase 1: the stego ride
The head took three tries. A plain bigger A-frame didn't read as a head. Lifting
the old jaw 70° flipped the snout straight up. What works is a wide, flat snout
hinged at the back of the jaw line, with eyes sitting on the snout so they
peek over the nose from the car. `MOUTH_OPEN` runs from about −26° (shut) to
4° (wide), ready for the phase 3 intro. At the finish the camera only swings
about 13° off straight ahead: a phone held upright sees a narrow slice side to
side, and a wider swing lost either the car or the tail. During a boost, taps
still add their 20% on top, so tapped boosts reach about 2.3× cruise. That's
deliberate, because tapping must never feel like it cancels the boost. Headless
testing uses chrome-headless-shell; full Chromium won't start in the sandbox.
`?freeze` stops the game's own clock so a script can step it, and the scripts
are in `scripts/stills/`. Review stills stay out of git, as in vroom. The page
itself is a private artifact with a local copy in `reviews/`.
