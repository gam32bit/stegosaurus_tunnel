# Devlog

## Now
_Updated 2026-12-12_

- **Works:** pick the blue car or the train, then ride a creature that now
  looks like a stegosaurus: up its arched, plated back to 24 m, over the
  hips, three times round its coiled tail, and out the straight tip. All
  tests and six replayed rides pass. Review page:
  https://claude.ai/artifact/8hRexSFJgVmTz4wFD7cfSD (private).
- **Not yet tried on the phone:** the whole new shape. Two things only the
  phone can answer: does it hold 60 fps with the giant see-through plates
  overhead (read `?debug` on the pick screen, at about 200 m and in the
  finish orbit), and is the boosted spin into the tightest loop fun or too
  much? If too much: let the boost run out before the coil, or loosen it
  (`coilTight`/`coilLoose`), as laid out on the review page. The one-tap
  distance and longer tap sounds from earlier today are also still untried.
- **Next:** Joseph's phone check and spin decision, then phase 3 (~Dec 19):
  the living intro, the finish celebration and his voice recordings, which
  he'll add to `recordings/` later this week.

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

## 2026-12-12 — the climb and the coiled tail
The old creature was a 600+ m tube lying flat, which reads as a snake however
it's dressed. So the length went into the tail instead: three loops winding
down from a 16 m turn to a 36 m one, about 465 m of the 740. The body is now
short and arched, with a belly, plates up to 20 m tall, pillar legs and tail
spikes. The track is laid out as real 3D distance (heading + slope), so
everything placed "at s" still lines up on the slopes.

The tail drop is shaped (1−u)^5 because ^3 let the first loop pass only 6 m
under the base of the tail. The climb rises fast off the neck so the height
shows early. I swung the body 28° right at the neck so the pick screen sees
the plated back beside the head; at 17° it hid behind the head again.

In the tight loops a straight line of sight cuts across the bend into the
inner wall. So the view shifts toward the outside of the turn, but mostly at
the spot it aims at: the camera rides high, where the A-frame is narrow, and
moving the camera itself the full amount clipped the train's camera into the
wall (`cam.turnSwing*`). A new test checks the whole line of sight stays
inside the tunnel.

Not verified: GPU load from the big translucent plates (headless counts draw
calls, not overdraw), and whether about 170°/s of boosted spin at the top of
the coil is fun for a toddler.
