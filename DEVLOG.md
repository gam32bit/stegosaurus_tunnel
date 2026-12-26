# Devlog

## Now
_Updated 2026-12-26_

- **Works:** the whole game, with three levels. He holds to go; the vehicles and drivers he
  didn't pick race him and go flying when he bumps into them, each shouting in the voice
  Joseph recorded. How many (0 to 3) is picked on the "WHERE TO?" screen and remembered.
  Every test passes (`npm run check`).
- **Only on this computer so far:** all of that. The public page still has the Christmas Day
  version, until `main` is pushed.
- **Not checked by a person:** the four shouts in the game (does the crash drown out the end of
  one?), whether about 6 bumps a ride is right (10 was a little too often), the number picker,
  and how smoothly it runs on the phone with three others on the road (`?debug` shows it).
- **Waiting on Joseph:** do the walls of tiles stay? If so, should the others keep
  bursting through some of them (about half) ahead of him, or bounce off and leave them to him?
  Older: "You selected BLUE CAR" in tiles too? Start the red train's song at the tune?
- **Next:** play it on the phone, then push to publish.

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

## 2026-12-12 — phase 3: the creature comes alive
The plan's full circle round the creature didn't survive a portrait phone:
side-on the creature is far too long, so most of the circle showed a slice of
body with no head. The camera rises from the pick view and swings 20° round
instead. On the pick screen a head raised 24° read as a tower of tiles from
down at the vehicles, so it waits at 12° and rears to 26° only for the roar.
The head now hangs on a neck hinge with its ride pose unchanged; a check
against the previous commit found 0 of 928 tiles moved mid-ride. Taps are
ignored until 0.4 s after the camera takes off, so the pick taps can't skip
it, and the skipping tap never drives. Whether a mashing toddler should be
able to skip his first intro before it roars is still Joseph's call. Timers
for the finish buttons and voices now run on the game clock, not setTimeout,
so the frozen-clock test scripts see what the phone sees. Longer test clips
turned up two silent-sound bugs that short ones had missed: the happy roar was
dropped when a cheer was still talking, and a quick ride again left "you did
it!" holding the voice, so the next intro roared in silence (`sfx.quiet()` on
restart). `npm run sounds` drops takes that are only background hiss, which it
otherwise boosted by 48 dB into a burst of noise.

## 2026-12-19 — real tiles, then bigger
Joseph asked for the creature to be built only from real tiles: nothing
stretched, the plates stacked from small tiles, and the eyes and teeth made
of tiles instead of googly eyes. A Tiler that only takes positions in tile
units, never sizes, made stretching impossible, and smoke checks every tile.
At one tile to a wall a real-tile face was too coarse to read, and Joseph
asked for bigger, so `across` makes the tunnel N tiles a wall. He chose the
rainbow over a realistic green because it looks like what he built with
Dylan. A face reads only where the eyes stand out against the dark sky: a
white tile in front of colored see-through tiles washes out. That's why the
eyes stand up over the forehead, and why at three tiles they're hexagons
peeking over the roof. Square four-tile eyes and eyes set into the forehead
both disappeared, and an 8 m mouth let the raised beak hide the forehead from
the low pick camera, so the mouth stays one tile high at every size. A wider
tunnel needs the tail's loops further apart and further below each other.
At three tiles that forces a choice between two loops (a shorter ride) and a
back raised to 36 m (a ride a third longer), so each size carries its own
coil, leg and gate numbers, and `?size=` lets him compare on the phone. The
gates had been fixed distances along the track; at biggest the first boost
would have fired halfway up the climb, hence per-size checkpoints. A shader
compiled the first time a boost pad came into view, a possible mid-ride
stutter, so main.js now compiles everything at load. 1,111 and then 1,887
tiles ran smoothly on his phone; nothing bigger has been tried there.

## 2026-12-22 — a full circle, a shorter tail, big walls, a song and a street light
**The tail.** Joseph wanted it a little shorter so the intro could show all of
it. One and a half loops is the shortest that works: at one, or one and a
quarter, the drop is steeper than 15°, and two tighter loops ran into each
other. The tip now points back toward the head, out in the open where the wag
shows. The cost is the ride, 25 s down to 20.

**The circle.** Phase 3 gave up on this because side-on the creature ran off an
upright phone. It works now because the camera's distance is worked out for
every angle from the creature's outline and the screen's shape (roughly 280–410 m
upright), with the fog pushed back to match. Skipping from that far out would
have flown through the dark and through the creature, so a far skip cuts to the
head first.

**The walls.** Full-size squares don't fit the A-frame, but it's nearly an equal-sided
triangle, so nine triangles fill it, leaning back slightly to clear the
ridge. The first burst threw a tile across the camera, because floor friction
was braking tiles still on their way up. Gates still use small tiles; he only
asked about the walls.

**The song.** The toy repeats itself exactly every 19.017 s, so one round loops
cleanly. The mp3 holds a little extra at each end and loops between two points
inside it, because mp3s can add silence at their ends. It first started when
the train was picked; Joseph wanted it only for the race, which is also where
the countdown came from.

**The street light** is drawn on the page, not in the 3D scene, so it stays big
and clear of the vehicle either way up. Taps at the red light rev on the spot
so mashing doesn't feel broken, and a finger still down on green sets off.

## 2026-12-23 — drivers, two more trains, and a way through it all
(Built on the 22nd.) **The voices are in git.** Joseph chose to commit the six
driver clips along with everything else. His earlier OK for a public page
assumed no voices or likeness, so that has to be asked again, and a public copy
without them would need the history cleaned, not just the files deleted. Baby
Dylan is `boy` in the code; his name on screen is in one place, `config.js`.

**Mashing decides the design.** Each screen ignores taps until the camera has
arrived, because taps on the title were picking drivers that were still specks
in the distance. Tapping the same driver again only flashes the ring; it used to
restart their line, so it stuttered. While the driver gets in, taps only hurry
them, and that has to be undone at the finish or they leap out at double speed.
The screens hold until the driver's line is over.

**Things that had to give way.** The street light used to swing down as the
driver walked up, and hid the jump, so it now waits until they're seated. On a
phone lying down, the start-line view had always had the vehicle off the bottom
of the screen; it now tips up only as far as the driver's feet allow. The
headlamps bleached the pale trains wherever the camera faces them, so they're
dimmed on the pick screen and at the finish.

**The vanishing rings.** The glowing rings on the floor disappeared at one
particular camera angle. The floor was two triangles 4 km across, and rounding
put it in front of things 3 cm above it. Nudging its depth wasn't enough; cutting
it into squares was.

**The yellow tune** is two toots and then 16 beats, so the toots play once and
only the 16 beats loop. The recording was so quiet that boosting it brings up the
room as well: it's cleaned first, but nobody has listened for voices behind it. The
blue train has the made-up chugging the red one started with, as Joseph asked.

A test that compared two sound rates in real time failed whenever the computer
was busy. It now counts the chugs themselves.

## 2026-12-24 — tile questions, a wider title, and the snout in the wall
**The stray tiles** above the drivers and vehicles were the stegosaurus's snout: head up, it
reached 1.5 m through the wall of tiles, and showed whenever the camera moved. Hiding the
level as soon as the wall was whole fixed the later screens but not the dive from the
title, where the wall is still going up around the snout. Working out when everything in
sight was covered only shortened it. What cured it was standing the wall closer (4.2 m
past the start line, not 6), in front of the nose. Past about 4.4 m it comes back; the flow
test now watches for that on every frame.

**The title** now shows the whole stegosaurus, at the cost of a smaller head: any further
back and it stops reading as a face. The camera drifts, so it has to fit at both ends of the
drift, not just where it starts. The letters on the questions aren't there at all during
a race, so nothing sways unseen on the phone.

## 2026-12-26 — somebody to bump into
Dylan played it on the phone and the computer. He holds rather than taps, doesn't steer
yet, and what he loved in vroom was knocking over the trash cans. So the checkpoints and
counters went, and the fun had to come to him: everything here is judged by a ride where he
only holds "go" and never steers.

**The other racers** aren't scripted (the horses still are). They come past, weave about in
front and slow down, never far ahead. At first each decided by chance whether to get in his
way, so two or three could crowd in together: about 10 bumps a ride, which Joseph found a
little too often. Now they take turns, with a breather after each bump: about 6. The rest keep
to one side of where he was a moment ago, not where he is, so that somebody steering for him
can still catch them.

**How many** is picked on the level screen, not on a screen of its own (one more thing between
him and the race) or in a menu (there isn't one). It's remembered, since it's Joseph's choice
more than Dylan's. With 0, the race track still has its four horses.

**Luck in the tests.** Once the racers bumped at random, the test that counts engine sounds
passed or failed by chance. It now runs with nobody else on the road.
