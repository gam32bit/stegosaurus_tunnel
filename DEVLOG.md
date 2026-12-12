# Devlog

## Now
_Updated 2026-12-12_

- **Works:** the whole stegosaurus ride in the blue car. Joseph played it on
  his phone on 12 Dec: "looking great honestly". Tap to go, tap a side to
  steer. Gates and smash walls alternate, and a rainbow pad appears after
  three for a boost. The car goes out the tail to tile confetti and a
  ride-again button.
- **Decided:** ride length stays as is (25–40 s). He tried it and it's fine.
- **Not yet checked:** he didn't report a frame-rate number, and nobody has
  said whether the stand-in sounds are OK. The creature is small on screen at
  the finish, and the head doesn't move yet (both come in phase 3).
- **New request:** more variety, "Mario Kart vibes": going up and down, and
  spirals where you spin for a while. Two things are still open:
  - What "spiral" means. Either a helix (circling round while climbing or
    dropping, like a parking-garage ramp) or a corkscrew (the tunnel twists,
    so the car rolls round the walls and the world spins). Both are possible.
  - Where it goes in the schedule. Phase 1 finished 3 days early. It should
    land before the phase 3 intro, because the intro's camera circles the body
    and must follow the new shape.
- **Next:** phase 2 (~Dec 17): the train, the pick-a-vehicle screen and the
  studio page. Then the hills and spirals. Voice recordings into
  `recordings/` whenever they're ready.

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
