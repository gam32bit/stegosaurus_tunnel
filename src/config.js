// All feel-tuning lives here. Units are "game meters" and seconds. For scale:
// the blue car is 1.7 long, one magnet tile is 4 across, the tunnel is ~3.4 tall.
export const CFG = {
  // ---- driving (same rules as vroom: tap = push, hold = cruise, let go = coast)
  // Phase 2 sped everything up ×1.6 (cruise was 13, so fast tapping read ~15;
  // now it reads ~25). To change the speed again, scale the starred (*)
  // numbers together — and remember the ride's length is set by the
  // creature's shape below (climb, tail loops), so a faster ride is shorter.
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
    // (they sit where they do because of the creature's shape: the first
    // three climb the back, so the first boost blasts over the top and down
    // into the coil; the last three spiral down the tail, so the second boost
    // shoots him out of the uncurling tip to the finish)
    checkpoints: [46, 84, 122, 300, 450, 600],
    padLead: 36,
    wallHitSpeed: 0,        // walls burst at any speed (he can't miss or fail)
    smashShake: 0.22,       // camera shake strength when a wall bursts
  },

  // ---- the stegosaurus, and the ride through it (track.js draws the line)
  stego: {
    tile: 4,                // magnet-tile size
    lean: 58,               // how steep the A-frame walls stand (degrees from floor)
    breathe: 0.025,         // how much the body swells while breathing
    neck: 8,                // flat stretch behind the head before the back starts to rise
    neckTurn: -28,          // the body swings off this many degrees (− = to the right) as it
                            // climbs, so the pick screen sees the back rising beside the head
    climb: 165,             // how long the climb up the back is, to the hips (m)
    height: 24,             // how high the back rises at the hips (m) — the top of the ride
    tailBase: 22,           // a short run along the top before the tail starts to curl
    tailLoops: 3,           // how many times round the coiled tail goes
    coilTight: 16,          // turn radius at the top of the coil (smaller = tighter spin)
    coilLoose: 36,          // turn radius at the bottom, just before it uncurls (keep it at
                            // least ~6.5 m wider per loop than coilTight, so loops don't touch)
    curlIn: 25,             // how gently the tail starts to curl (m)
    curlOut: 30,            // how gently it uncurls at the bottom (m)
    tailTip: 25,            // the straight tip of the tail at the very end (m)
    plates: 20,             // how tall the biggest back plates are, over the hips (m)
    belly: 11,              // how deep the belly hangs below the tunnel floor (m)
  },

  // ---- chase camera, kept INSIDE the tunnel
  cam: { dist: 4.9, height: 1.55, lookAhead: 4.5, lookUp: 0.6, follow: 0.4,
    fovPortrait: 72, fovLandscape: 60, damp: 6,
    // In the tight coil of the tail, the view swings toward the outside of
    // the turn so it looks down the middle of the tunnel, not into the inner
    // wall. turnSwing 1 = exactly enough to stay centered; 0 = off.
    // The camera itself rides high where the tunnel is narrow, so it moves
    // only a little (turnSwingCam) and the spot it looks at moves the rest.
    turnSwing: 0.5, turnSwingCam: 0.4, turnSwingLook: 1.6,
    // how far you can see before things fade into the dark: far enough to see
    // the whole creature from the pick screen, and the other loops of the
    // tail through the tunnel walls (fogStart → fogEnd, in meters)
    fogStart: 60, fogEnd: 420 },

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
    leave: 1.4,             // seconds for the trap door to swallow the other one while the
                            // chosen one rides its ring to the start line (the camera holds still)
  },

  // ---- the intro: the creature comes alive before every ride
  // While he waits at the start line, the creature stands with its head up and
  // its mouth shut. Then, in order (seconds):
  //   hold → the camera flies up and round the creature → it ROARS (head
  //   shakes, a rainbow wave runs from its head to the tip of its tail) → it
  //   opens wide and lowers its head until the jaw lies on the floor → the
  //   camera swoops down behind him. ≈ 9 s from picking to driving.
  // A tap skips straight to the swoop (but not in the first `skipAfter` s of
  // the flight, so the taps that picked his vehicle don't skip it by accident).
  intro: {
    holdAgain: 0.5,         // pause before flying off on "ride again" (picking uses pick.leave)
    fly: 2.6,               // the camera rising and arcing out to see the whole creature
    roar: 1.7,              // the roar: mouth wide, head shaking
    lower: 2.2,             // opening up and lowering the head to the floor
    swoop: 1.4,             // the camera swooping down behind his vehicle
    skipAfter: 0.4,         // taps can't skip until this long after the camera starts to fly
                            // (make it 99 to make the intro unskippable)
    skipSwoop: 0.8,         // after a skip, how quickly the camera gets behind him
    headUp: 12,             // how far the head is raised while he waits (degrees)
    roarUp: 26,             // …and how far it rears up as it roars
    waveSpeed: 210,         // how fast the roar's rainbow runs down the body (m/s)
    arc: 20,                // how far round to the creature's side the camera swings as it
                            // rises (degrees). A full circle doesn't fit an upright phone:
                            // side-on, the creature is far too long to fit on the screen
    // how far the camera can see while it's up high showing the whole creature
    // (in the ride it's cam.fogStart → cam.fogEnd)
    fogStart: 170, fogEnd: 560,
  },

  // ---- the finish: out of the tail
  finish: {
    wag: 2.2,               // how far the tail tip swishes side to side (m)
    wagRate: 2.4,           // swishes per second
    wagLength: 40,          // how much of the tail (from the tip, m) joins the wag
    wagTime: 4.5,           // how long it wags for (s)
    confetti: 90,           // tiles that burst out of the tail spikes and over the car
    waveSpeed: 70,          // the rainbow running from the tail tip back up the body (m/s;
                            // slower than the roar's, so it's still on the tail behind the car)
    buttonsAfter: 1.6,      // seconds after the car stops before ride again / pick again appear
    voiceAfter: 1.2,        // the "you did it!" clip waits this long after the happy roar starts
  },
};
