# Stego

A tap-to-go racing game for a toddler: pick a driver and a toy car or train, and
race through living creatures made of magnetic tiles: in the stegosaurus's mouth
and out its tail, or up a ramp into the top window of a four-storey barn and down
through its floors, past the animals, to the doors at the bottom. Built with three.js and Vite; plays in a phone browser.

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

The screens go: title → who's driving (three drivers) → which vehicle (the blue
car; the red, yellow and blue trains) → which level (the stegosaurus or the barn)
→ the race. On each, a tap anywhere picks whatever is nearest.
The creature then comes alive (the camera circles it while it wags its tail, it
roars, and it lowers its head to let him in; at the barn the animals call, the
rooster on the roof crows, and the drawbridge comes down); a tap skips that. The driver walks
up and hops in, a street light counts 3, 2, 1, and from green on, every tap drives.
At the finish the driver jumps out and dances, and four buttons offer the same
ride again, or another driver, vehicle or level. Extras while `npm run dev` is
running:

- `…/studio.html`: each vehicle and driver on its own, to turn and compare with
  the real toys (dev only, not in the build)
- `?v=car`, `train` (the red one), `yellow` or `blue`: straight to the start line,
  no screens, intro or first countdown; add `&who=guy`, `baby` or `boy`, and
  `&level=barn` for the barn
- `?screen=who`, `pick` or `level`: start on that screen
- `?nointro`: ride again goes straight to the street light
- `?debug`: frame rate and speed in the corner
- `?size=small`, `big`, `bigger` or `biggest`: try the stegosaurus at another
  size for that visit (1, 2 or 3 tiles to each tunnel wall; the default,
  `bigger`, is set by `size` in `src/config.js`). Combine with others:
  `?size=big&debug`

All the feel numbers (speed, taps, boost, steering, camera, sounds, the intro's
timings) are in `src/config.js`, with a plain-language comment on each.

## Recordings
Put voice memos in `recordings/cheer/`, `recordings/boost/`, `recordings/roar/`
or `recordings/finish/` (any phone format), then run `npm run sounds`. Each memo
is split at its pauses into separate clips, trimmed, leveled to match vroom's
voices, and saved in `public/sounds/` with a `clips.json` list the game reads.
Until a moment has clips, a made-up stand-in sound plays for it.
`recordings/` itself is never committed.

The barn's animals each have a folder too: `recordings/cow/`, `pig/`, `sheep/`,
`hen/`, `duck/`, `horse/` and `rooster/` (the rooster crows in the intro and at the
finish). An animal with several clips picks a different one each time.

The drivers' lines (`guy-start.mp3`, `guy-end.mp3` and so on: one when a driver is
picked, one at the finish) are cut by the same command from the phone videos in
`references/` named at the top of `scripts/sounds.mjs`.

Three more sounds are always there: `crash.mp3` (bursting through a wall), and
`train-song.mp3` and `yellow-song.mp3` (the red and yellow trains' tunes during a
race; the blue train just chugs). To cut a tune again from a phone video of the
toy, run `python3 scripts/song.py red <video>` or `… yellow <video>` (needs ffmpeg,
numpy and scipy); the times it cuts at are at the top of that script.

## Checks
`npm run smoke` tests the driving rules and how both levels are built. `npm run check` runs those and everything
else in about a minute and a half: it plays the whole game through its real buttons in a
hidden browser, on a phone held upright and on its side, and saves a still of
every screen. (It borrows Playwright and its browser from the sister project,
`../vroom`; the scripts are in `scripts/stills/`.)
