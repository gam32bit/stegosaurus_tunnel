# Devlog

## Now
_Updated 2026-12-12_

- **Works:** pick the blue car or the train, then ride the stegosaurus. The
  pick screen has a trap door for the vehicle he didn't choose and a "You
  selected TRAIN/CAR" banner. Both vehicles ride it, with engine sounds and
  boost speed lines. Joseph played it on the phone: 60 fps, sound working,
  "selection looks better, length felt good, boost looks good".
- **Just changed, not yet tried on the phone:** taps now carry farther (one
  tap rolls about 7 m) and the tap sounds last about a second. This makes
  rides about 25 s however he taps. If that feels short, lengthen the body.
  The 60 fps reading was taken before the body got 1.6× longer, so it needs
  re-reading, especially in a boost.
- **Decided (spiral):** the spiral is the TAIL, curled up. The ride climbs
  to the coil, then spirals DOWN through it, and the coil loosens as you
  descend until the last stretch to the finish is straight. That's a
  descending helix whose turns widen (not a corkscrew; the floor stays down).
  The climb could be the high arched back over the hips, which would also
  help it look like a stegosaurus. His note "doesn't really look like a
  stegosaurus" is still open.
- **Next:** build the climb and the uncurling tail (see the 12 Dec phase 1
  entry for which pieces won't follow a sloped track on their own). Then
  phase 3 (~Dec 19): the living intro, the finish celebration and his
  voice recordings, which he'll add to `recordings/` later this week.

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

Notes for hills and spirals. The track is flat today: `Track` integrates
heading only, so y = 0 everywhere, and `frame()` is yaw only. Rider lanes,
the camera, the gates, walls and pads, and every creature tile are placed
through `toWorld()`/`frame()`. So a full 3D frame (pitch, plus roll for a
corkscrew) should carry everything with it. The pieces that won't follow
automatically:
- the smoke test's 39 m minimum bend radius (a helix needs tighter);
- the legs, which must reach the flat floor when the body rises;
- the finish and overview cameras, which assume a level track.

## 2026-12-12 — phase 2: the train, the pick screen, and a faster ride
**Lights.** Both vehicles share two point lights owned by the scene (`LampRig`).
The number of lights never changes, so no material recompiles when the vehicle
or screen changes; a recompile would stutter on the phone. `scripts/stills/perf.mjs`
checks this: the shader count stays at 24.

**Sound unlock.** Chrome doesn't count a touch's finger-down as a user
gesture; the lift does. So picking happens on the button's click, and sound
also unlocks on `pointerup`. The headless test browser plays sound with no
tap at all, so this can only be checked on the phone. Joseph heard sound and
doesn't mind which tap starts it. That browser also draws in software at
12–16 fps, so the game runs slower than real time there. The tests wait for
a state rather than a fixed time.

**Speed.** Joseph asked for ~25 instead of ~15. Every speed and every
distance along the course was scaled ×1.6 together (the starred lines in
config), so ride time and the felt turning rate stayed the same. A new smoke
check makes sure a tapped boost across the finish stops before the runway
ends. He then asked for taps to carry farther: `tapBoost` 3.2→6, `coastDecel`
3.5→2.4. That moved ride time from 25–39 s to about 25 s for everyone, which
he hasn't felt yet.

**Steam and chugging.** At the new speed, steam drifted back into the camera.
Each puff now keeps enough of the train's speed that it never trails more
than about 2.5 m. The train's chug sound fires on the same counter as its
steam puffs, not on wheel turns: at 25 m/s the wheels spin about 16 times a
second, which would buzz.

**Car engine.** The car's engine is one voice made once. Taps rev it by
bending its pitch (detune), while speed sets the base pitch, so the two never
fight over the same control. Hammering taps creates zero new sounds
(`sound.mjs` counts them). The siren as the car's show-off was replaced by
"vroom VROOM" at his request; the siren stays on the boost.

**Trap door.** The opaque floor already hides anything below y = 0, so a
sinking vehicle reads as falling through. The doors slide apart rather than
swinging down, because a flap swinging below the floor would vanish at once.
The banner sits top-middle, so it doesn't cover the vehicles.

