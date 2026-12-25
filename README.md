# Stegosaurus Tunnel

A tap-to-go racing game for a toddler: pick a driver and a toy car or train, and
race through things built of magnetic tiles: in the stegosaurus's mouth and out its
tail; up a ramp into the top window of a four-storey barn and down through its
floors, past the toy animals, to the doors at the bottom; or once round a race
track against four toy horses. Built with three.js and Vite; plays in a phone browser.

**Play it:** https://gam32bit.github.io/stegosaurus_tunnel/ (pushing `main` to GitHub updates
that page by itself, in a minute or two; the steps are in `.github/workflows/pages.yml`)

## Setup
```bash
npm install
```

## Usage
```bash
npm run dev      # then open the printed address (Network: … on a phone)
npm run smoke    # logic tests
npm run check    # every test, in a hidden browser too (see Checks)
npm run build    # static build into dist/
npm run sounds   # voice memos in recordings/ → the game's sounds (see below)
```

The screens go: title → who's driving (three people and a dog) → which vehicle (the
blue car; the red, yellow and blue trains) → which level (the stegosaurus, the barn
or the race track) → the race. On each, a tap anywhere picks whatever is nearest, and
whatever the mouse or a finger touches gives a hop. A wall of tiles stands behind
them, and breaks away once a level is picked. Each level's card shows the whole of it
from the air (where from is `view`, in `levels` in `src/config.js`).
The creature then comes alive (the camera circles it while it wags its tail, it
roars, and it lowers its head to let him in; at the barn the animals call, the
rooster on the roof crows, and the drawbridge comes down; at the race track the
statue of a horse rears up and neighs, and the horses line up); a tap skips that. The driver walks
up and hops in, a street light counts 3, 2, 1, and from green on, every tap drives.
At the finish the driver jumps out and dances, and four buttons offer the same
ride again, or another driver, vehicle or level. Extras while `npm run dev` is
running:

- `…/studio.html`: each vehicle, driver and farm toy on its own, to turn and compare with
  the real toys (dev only, not in the build)
- `?v=car`, `train` (the red one), `yellow` or `blue`: straight to the start line,
  no screens, intro or first countdown; add `&who=guy`, `baby`, `boy` or `dog`, and
  `&level=barn` or `&level=oval` for the barn or the race track
- `?screen=who`, `pick` or `level`: start on that screen
- `?nointro`: ride again goes straight to the street light
- `?debug`: frame rate and speed in the corner
- `?size=small`, `big`, `bigger` or `biggest`: try the stegosaurus at another
  size for that visit (1, 2 or 3 tiles to each tunnel wall; the default,
  `bigger`, is set by `size` in `src/config.js`). Combine with others:
  `?size=big&debug`

The horses never win: they wait if he stops, and he passes the last of them just
before the line. That's `oval.horses` in `src/config.js`.

Behind each level is a simple painted scene: a jungle with volcanoes at sundown, farm
fields, and the Kentucky Derby's grandstand. The colors are `scenery` in
`src/config.js`; the shapes are in `src/scenery.js`. How far he can weave to each side
is each level's `weave`, also in `src/config.js`; how easily taps take him there is
`steerReach`, `steerTapNudge` and `steerHold`. He always faces straight down the road
and slides across it; `laneAccel` and `laneResponse` say how softly.

All the feel numbers (speed, taps, boost, steering, camera, sounds, the intro's
timings) are in `src/config.js`, with a plain-language comment on each.

## Recordings
Put voice memos in `recordings/cheer/`, `recordings/boost/`, `recordings/roar/`
or `recordings/finish/` (any phone format), then run `npm run sounds`. Each memo
is split at its pauses into separate clips, trimmed, leveled to match vroom's
voices, and saved in `public/sounds/` with a `clips.json` list the game reads.
Until a moment has clips, a made-up stand-in sound plays for it.
`recordings/` itself is never committed.

The drivers' lines (`guy-start.mp3`, `guy-end.mp3` and so on: one when a driver is
picked, one at the finish; the dog's too) and the farm's animals are cut by the same
command from the phone videos in `references/` named at the top of `scripts/sounds.mjs`.
The rooster on the barn's roof, the hens, pigs, cows and horse inside it, and the big
tile horse at the race track (`statue`) each have their own; the four horses he races
use the barn horse's, each at its own pitch (`pitch`, in `oval.horses` in
`src/config.js`). The farmer has his own line too: in the intro, as you come out of the
doors, and at the party.

They have folders too, for more: `recordings/cow/`, `pig/`, `hen/`, `horse/`, `statue/`,
`farmer/`, `rooster/`, `dog-start/` and `dog-end/`. One with several clips picks a
different one each time.

`boom.mp3` (from `references/boom.mp4`, cut by the same command) plays when the wall of
tiles breaks to show the level you picked.

Three more sounds are always there: `crash.mp3` (bursting through a wall on the ride), and
`train-song.mp3` and `yellow-song.mp3` (the red and yellow trains' tunes during a
race; the blue train just chugs). To cut a tune again from a phone video of the
toy, run `python3 scripts/song.py red <video>` or `… yellow <video>` (needs ffmpeg,
numpy and scipy); the times it cuts at are at the top of that script.

## Checks
`npm run smoke` tests the driving rules, the horse race, and how all three levels are built. `npm run check` runs those and everything
else in about two and a half minutes: it plays the whole game through its real buttons in a
hidden browser, on a phone held upright and on its side, and saves a still of
every screen. (It borrows Playwright and its browser from the sister project,
`../vroom`; the scripts are in `scripts/stills/`.)
