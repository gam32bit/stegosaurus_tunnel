// All feel-tuning lives here. Units are "game meters" and seconds. For scale:
// the blue car is 1.7 long, one magnet tile is 4 across, the tunnel is ~3.4 tall.
export const CFG = {
  // ---- driving (same rules as vroom: tap = push, hold = cruise, let go = coast)
  cruise: 13,               // top speed while a finger is down
  accel: 9,                 // ramp-up while holding
  coastDecel: 2.2,          // gentle slowdown after release (low so taps carry momentum)
  tapBoost: 2.0,            // instant speed gain per tap
  tapMaxFactor: 1.2,        // rapid tapping can push this far past cruise
  finishDecel: 20,          // how quickly the car rolls to a stop past the finish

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
    accel: 40,              // how hard it shoves you up to boost speed
    settleDecel: 9,         // how quickly overspeed bleeds off once it ends
    fovKick: 16,            // extra camera field of view at full boost (degrees)
    pullBack: 1.6,          // camera drops this far further behind
    trailRate: 40,          // rainbow stars per second behind the vehicle
  },

  // ---- the course: everything is measured in distance along the track.
  // The car starts outside the open mouth; the finish is just past the tail.
  course: {
    // checkpoints in order; they alternate gate / wall, starting with a gate.
    // A pad appears after every 3rd one, `padLead` ahead of it.
    checkpoints: [44, 84, 124, 232, 288, 328],
    padLead: 40,
    wallHitSpeed: 0,        // walls burst at any speed (he can't miss or fail)
    smashShake: 0.22,       // camera shake strength when a wall bursts
  },

  // ---- the stegosaurus
  stego: {
    tile: 4,                // magnet-tile size
    lean: 58,               // how steep the A-frame walls stand (degrees from floor)
    bodyLength: 420,        // mouth to tail
    curveAmp: 16,           // how far the body snakes side to side
    curveWave: 170,         // length of one full side-to-side snake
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
};
