// All feel-tuning lives here. Units are "game meters" and seconds. For scale:
// the blue car is 1.7 long, one magnet tile is 4 across, the tunnel is ~3.4 tall.
export const CFG = {
  // ---- driving (same rules as vroom: tap = push, hold = cruise, let go = coast)
  // Phase 2 sped everything up ×1.6 (cruise was 13, so fast tapping read ~15;
  // now it reads ~25). The body got ×1.6 longer to match, so a ride still
  // takes 25–40 s. To change the speed again, scale ALL the starred (*)
  // numbers together, here and in course/stego below.
  cruise: 21,               // * top speed while a finger is down
  accel: 14.4,              // * ramp-up while holding
  coastDecel: 2.4,          // gentle slowdown after release (low so taps carry momentum)
  tapBoost: 6,              // instant speed gain per tap. With these two, one tap from a
                            // stop rolls ~7 m over 2.5 s, and tapping once a second holds
                            // top speed (they were 3.2 and 3.5: 1.4 m, and frantic tapping)
  tapMaxFactor: 1.2,        // rapid tapping can push this far past cruise (25 when cruise is 21)
  finishDecel: 32,          // * how quickly the car rolls to a stop past the finish

  // ---- steering (copied from vroom's feel)
  steerResponse: 7,         // how fast steering leans in while a side is held
  steerTapNudge: 0.35,      // instant lean per tap toward the tapped side
  steerReturn: 0.6,         // drift back to center after release
  laneResponse: 6,          // higher = snappier weave
  maxLaneOffset: 1.4,       // wish for how far a full-lock tap weaves; the tunnel
                            // walls cut this down automatically (see rider.js)

  // ---- BOOST: its own timed mode. While it runs, BOTH the cruise speed and
  // the most a tap can add are raised, so tapping can never cancel it — the
  // thing that (most likely) made vroom's boost fizzle.
  boost: {
    factor: 1.9,            // speed while boosting, × cruise
    time: 4,                // seconds at full boost
    rampUp: 0.25,           // seconds to reach full boost
    fade: 1.0,              // seconds to fade back to normal afterwards
    accel: 64,              // * how hard it shoves you up to boost speed
    settleDecel: 14.4,      // * how quickly overspeed bleeds off once it ends
    fovKick: 16,            // extra camera field of view at full boost (degrees)
    pullBack: 1.6,          // camera drops this far further behind
    trailRate: 40,          // rainbow stars per second behind the vehicle
  },

  // ---- speed lines: white streaks shooting out to the screen edges in a boost
  speedLines: {
    count: 52,              // how many streaks at once
    clear: 0.5,             // keep this much of the middle clear (0 = none, 1 = the whole screen)
    length: 0.22,           // streak length, as a share of the screen height
    width: 0.016,           // streak thickness, same units (0.016 ≈ 6 pixels on a phone)
    speed: 2.4,             // how fast they shoot outward
    opacity: 0.9,           // how solid they look at full boost
  },

  // ---- the course: everything is measured in distance along the track.
  // The car starts outside the open mouth; the finish is just past the tail.
  course: {
    // checkpoints in order; they alternate gate / wall, starting with a gate.
    // A pad appears after every 3rd one, `padLead` ahead of it.
    checkpoints: [70, 134, 198, 371, 461, 525],   // *
    padLead: 64,            // *
    wallHitSpeed: 0,        // walls burst at any speed (he can't miss or fail)
    smashShake: 0.22,       // camera shake strength when a wall bursts
  },

  // ---- the stegosaurus
  stego: {
    tile: 4,                // magnet-tile size
    lean: 58,               // how steep the A-frame walls stand (degrees from floor)
    bodyLength: 672,        // * mouth to tail
    curveAmp: 25.6,         // * how far the body snakes side to side
    curveWave: 272,         // * length of one full side-to-side snake
    breathe: 0.025,         // how much the body swells while breathing
  },

  // ---- chase camera, kept INSIDE the tunnel
  cam: { dist: 4.9, height: 1.55, lookAhead: 4.5, lookUp: 0.6, follow: 0.4,
    fovPortrait: 72, fovLandscape: 60, damp: 6 },

  // ---- blue car
  car: {
    sirenRate: 2.6,         // red/blue swaps per second (doubles during boost)
    sirenIntensity: 26,     // how strongly the flashes light up the tiles
    sirenRange: 10,         // how far the light reaches
  },

  // ---- the train. It stands taller than the car, so the chase camera rides
  // a little higher behind it to see over the cab roof.
  train: {
    camHeight: 1.95,        // camera height behind the train (the car's is cam.height)
    camLookUp: 0.95,        // how high ahead the camera aims
    lampIntensity: 50,      // the yellow headlight glow on the tiles ahead
    lampRange: 10,          // how far that glow reaches
    lampAhead: 3.0,         // where the far glow sits, meters past the nose
    puffRate: 3,            // steam puffs per second while rolling slowly
    puffRateFast: 9,        // …and at full speed
    puffLife: 0.75,         // seconds a puff lives (short: the camera is right behind the stack)
  },

  // ---- sounds
  sound: {
    tapLength: 1.0,         // seconds one tap's sound lasts: the car's rev, the train's big chuff
  },

  // ---- the pick-a-vehicle screen
  pick: {
    spin: 0.5,              // how fast the two vehicles turn on their spots (radians/s)
    react: 1.3,             // seconds of flashing/tooting before the ride sets up
    swoop: 1.4,             // seconds for the camera to swoop down behind the chosen one
  },
};
