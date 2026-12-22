# Stego

A tap-to-go racing game for a toddler: drive the blue car or the train through
living tunnels made of magnetic tiles — in the stegosaurus's mouth and out its
tail. Built with three.js and Vite; plays in a phone browser.

## Setup
```bash
npm install
```

## Usage
```bash
npm run dev      # then open the printed address (Network: … on a phone)
npm run smoke    # logic tests
npm run build    # static build into dist/
npm run sounds   # voice memos in recordings/ → the game's sounds (see below)
```

The game opens on a pick screen: tap the left half for the car, the right half
for the train. The creature then comes alive (the camera circles it while it
wags its tail, it roars, and it lowers its head to let him in); a tap skips
that. A street light counts 3, 2, 1, and from green on, every tap drives. Extras while `npm run dev` is running:

- `…/studio.html`: each vehicle on its own, to turn and compare with the real
  toys (dev only, not in the build)
- `?v=car` or `?v=train`: skip the pick screen, the intro and the first countdown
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

Two sounds are always there: `crash.mp3` (bursting through a wall) and
`train-song.mp3` (the train's song during a race). To cut the song again from a
phone video of the toy, run `python3 scripts/song.py <video>` (needs ffmpeg,
numpy and scipy); the times it cuts at are at the top of that script.
