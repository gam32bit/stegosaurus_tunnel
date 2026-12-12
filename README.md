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
```

The game opens on a pick screen: tap the left half for the car, the right half
for the train. Extras while `npm run dev` is running:

- `…/studio.html`: each vehicle on its own, to turn and compare with the real
  toys (dev only, not in the build)
- `?v=car` or `?v=train`: skip the pick screen
- `?debug`: frame rate and speed in the corner

All the feel numbers (speed, taps, boost, steering, camera, sounds) are in
`src/config.js`, with a plain-language comment on each.
