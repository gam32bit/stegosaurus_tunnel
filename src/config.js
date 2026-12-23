// All feel-tuning lives here. Units are "game meters" and seconds. For scale:
// the blue car is 1.7 long, one magnet tile is 4 across, the tunnel is 6.8 tall
// (at size 'big').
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
    // (the sizes bigger and biggest, below, move them to fit their own shape)
    checkpoints: [46, 84, 122, 300, 450, 600],
    padLead: 36,
    wallHitSpeed: 0,        // walls burst at any speed (he can't miss or fail)
    smashShake: 0.22,       // camera shake strength when a wall bursts
  },

  // ---- the stegosaurus, and the ride through it (track.js draws the line)
  stego: {
    tile: 4,                // magnet-tile size

    // HOW BIG. Each size makes every wall of the tunnel (and its floor) `across`
    // tiles, and sets the numbers that have to change with it: a bigger tunnel
    // needs the tail's loops further apart, and a higher back, so they don't
    // touch (the smoke test checks). To try another size on the phone without
    // changing this, add ?size=big (or small, bigger, biggest) to the address.
    size: 'bigger',
    sizes: {
      // small: tunnel 4.2 m wide × 3.4 tall, a box head; ~1,100 tiles, a 26 s ride
      small: { across: 1, height: 24, climb: 165, tailLoops: 3, coilTight: 16, coilLoose: 36, firstDrop: 5, backLegs: 0.82, plates: 19 },
      // big: 8.5 × 6.8, a long head with a beak; ~2,000 tiles, a 29 s ride
      big: { across: 2, height: 24, climb: 165, tailLoops: 3, coilTight: 16, coilLoose: 52, firstDrop: 8, backLegs: 0.74, plates: 25 },
      // bigger: 12.7 × 10.2, with a shorter tail: one loop and a half, so its tip
      // comes round beside the body, pointing back toward the head; ~2,100 tiles,
      // a 20 s ride (it was 25 s with two loops)
      bigger: { across: 3, height: 24, climb: 165, tailLoops: 1.5, coilTight: 22, coilLoose: 46, firstDrop: 8, backLegs: 0.74, plates: 29,
        checkpoints: [50, 88, 126, 256, 330, 404] },
      // biggest: as bigger, with three loops: the back has to rise half as high
      // again to fit them; ~3,600 tiles, a 39 s ride
      biggest: { across: 3, height: 36, climb: 240, tailLoops: 3, coilTight: 20, coilLoose: 68, firstDrop: 8, backLegs: 0.74, plates: 29,
        checkpoints: [54, 128, 201, 400, 621, 842] },
    },
    // what those numbers mean:
    //   across     how many tiles make each wall of the tunnel, and its floor
    //   height     how high the back rises at the hips (m): the top of the ride
    //   climb      how long the climb up the back is, to the hips (m)
    //   tailLoops  how many times round the coiled tail goes
    //   coilTight  turn radius at the top of the coil (smaller = tighter spin)
    //   coilLoose  turn radius at the bottom, just before it uncurls (at least a
    //              tunnel's width + 2 m wider per loop than coilTight, so the loops
    //              don't touch)
    //   firstDrop  how hard the tail drops at the start of the coil (5 = gentle;
    //              bigger drops more in the first loop, so it passes well under the
    //              hips, and less after)
    //   backLegs   where the back legs stand, from the bottom of the climb (0) to
    //              the hips (1), clear of the coil's widest loop
    //   checkpoints  (if given) where the gates and walls go instead of course's:
    //              each boost pad still lands as far before the top of the back,
    //              and before the tail uncurls, as at big
    //   plates     the tallest plate wanted over the hips (m): the biggest that fits
    //              is used. Up to big: triangle 3.5 · diamond 6.9 · hexagon 10.4 ·
    //              tall hexagon 14.4 · hexagon with a large square 18.4 · …and a
    //              spire on top 22.7. From big up they're broader: 3 tiles across
    //              17.3 · with a row of squares 21.3 · 4 across 24.2 · with squares 28.2
    lean: 58,               // how steep the A-frame walls stand (degrees from floor)
    breathe: 0.025,         // how much the body swells while breathing
    neck: 8,                // flat stretch behind the head before the back starts to rise
    neckTurn: -28,          // the body swings off this many degrees (− = to the right) as it
                            // climbs, so the pick screen sees the back rising beside the head
    tailBase: 22,           // a short run along the top before the tail starts to curl
    curlIn: 25,             // how gently the tail starts to curl (m)
    curlOut: 30,            // how gently it uncurls at the bottom (m)
    tailTip: 25,            // the straight tip of the tail at the very end (m)

    // What it's built from. Every piece is a real tile at its real size (one
    // edge = `tile`), so these choose WHICH tiles go where, never how big.
    // The plates grow from one triangle at the neck to the biggest over the
    // hips (how tall: `plates`, set by the size above), then shrink down the tail.
    plateFade: 32,          // down the tail they shrink by about 2/3 every this many meters…
    platesStop: 18,         // …and stop this far before the tip, leaving the spikes on their own
    plateGapSmall: 4,       // meters from one plate to the next (other side) while they're one tile wide
    plateGapBig: 9,         // …and once they're hexagons, two tiles wide (wider plates, further)
    belly: 15,              // how deep the body hangs below the tunnel at most (m); it steps down
                            // a row of tiles at a time (at size big: 3.4 · 6.8 · 10.8 · 14.8)
    frontLegs: 0.4,         // where the front legs stand, from the bottom of the climb (0) to the hips (1)
                            // (the back legs: set by the size above)
    legRoomFront: 5.5,      // the body's underside stays this high off the ground at the front legs…
    legRoomBack: 8.5,       // …and at the back legs, so the legs show (back legs longer)
    legAcross: 1,           // how thick each leg is, in tiles: across the body (times `across`)…
    legAlong: 3,            // …and along it (so from the side they look massive)
    spikeSplay: 40,         // how far the tail spikes lean out from straight up (degrees)
    bigEyes: 'diamond',     // the big head's eyes: 'flat' = set into the forehead, a white
                            // corner triangle over a deep-blue one, wrapping round onto the
                            // sides; 'diamond' = squares on their points standing up off it
    // the small head's eyes (size small):
    eyeApart: 2.6,          // how far each eye stands from the middle of the head (m)
    eyeBack: 1.6,           // how far back from the front of the upper jaw the eyes stand (m)
    eyeTurn: 30,            // how far each eye turns outward (degrees; 0 = both face straight ahead)
    // colors, by name: yellow orange red pink purple blue teal sky white green mint deep
    // (the floor and the big head use every color of the set)
    bodyColors: ['blue', 'teal', 'sky', 'purple'],     // the tunnel walls, flanks and legs
    bellyColors: ['blue', 'teal', 'sky', 'purple'],    // the underside
    plateColors: ['yellow', 'orange', 'red', 'pink'],  // the plates
  },

  // ---- the barn, and the road down through it (track.js draws the line).
  // A straight ramp climbs to the window under the roof; then the road winds
  // left and right in figure-eights, dropping a storey between one loop and the
  // next, and comes out of the big doors in the barn's side.
  barn: {
    tile: 4,                // magnet-tile size (as the stegosaurus's)
    wide: 16, long: 28,     // the barn, in tiles
    storeys: 4,             // how many floors, counting the ground and the hayloft under the roof
    storey: 2,              // how tall each one is, in tiles
    ramp: 112,              // the ramp up to the window (m). Shorter is steeper: it's 14° now
    // the road inside, from the window to the doors: 'straight', how many meters;
    // or 'left'/'right', how many degrees, and how wide a turn (radius, m).
    // (It has to come out of the middle of the doors: the smoke test checks.)
    road: [
      ['straight', 26.12], ['right', 26, 26], ['straight', 25.227],
      ['left', 250, 19],                      // round the hayloft (wider: he's boosting)
      ['straight', 29.453],
      ['right', 268, 16],                     // round the third floor
      ['straight', 26.27],
      ['left', 268, 16],                      // round the second floor
      ['straight', 6.156],
      ['right', 134, 18],                     // round the ground floor…
      ['straight', 12.748],                   // …and out of the doors
    ],
    bendEase: 8,            // how gently each bend starts and ends (m)
    drops: [149, 255, 357], // where the road starts down to the next floor (m past the window)…
    dropLength: 42,         // …and how long each way down is (shorter = steeper)
    // where the gates and walls go (as course.checkpoints), and the boost pads. The
    // first three climb the ramp, so the first boost shoots him up it and he
    // CRASHES in through the window: that wall is the window. The second boost
    // takes him down the last way to the ground, and out of the doors
    checkpoints: [30, 54, 78, 126, 322, 424],
    pads: [104, 494],
    runway: 10,             // the finish line is this far outside the doors (m)
    // colors, by name (see bodyColors above): the walls and roof are the ones in
    // the barn you built together
    wallColors: ['orange', 'red', 'yellow', 'pink', 'purple'],
    roofColors: ['blue', 'teal', 'sky'],
    fenceSplay: 60,         // how far the fence of triangles along the road leans out (degrees)
    // the camera, where it differs from cam below: no tunnel walls to keep clear
    // of, so it needn't lean out of the bends; and it can see further
    cam: { turnSwing: 0, fogStart: 150, fogEnd: 700 },
  },

  // ---- the race track: once round a big ellipse, against four toy horses (track.js
  // draws the line, creatures/oval.js builds it, race.js runs the horses)
  oval: {
    tile: 4,                // magnet-tile size (as the others')
    long: 98, wide: 58,     // the ellipse: from its middle to its far ends, and to its sides (m)
    straight: 40,           // the straight bit in the middle of each long side (m)
    line: 12,               // the start-and-finish line is this far in front of where he waits (m)
    across: 4,              // how many tiles wide the road is
    // where the gates and walls go (as course.checkpoints), and the boost pads. The
    // second boost takes him past the last horse and over the line
    checkpoints: [72, 114, 156, 286, 354, 422],
    pads: [194, 464],
    fenceSplay: 60,         // how far the fence of triangles leans out (degrees)
    statue: { x: -19, z: 100, yaw: 135 }, // the tile horse on its stand: where (m left of and past the start), and
                            // which way it faces (degrees; 180 = straight back at him)
    // THE HORSES. They're there to be raced, not to beat him: how far each one is in
    // front of him (+) or behind (−) goes by how far round HE is, so they wait if he
    // stops, and HE ALWAYS WINS, however slowly he taps. Each gets overtaken once,
    // one after another, the last of them in the second boost; one comes back at him.
    horses: {
      size: 2.7,            // how tall they are (m; the car's about 1.5)
      stride: 4.6,          // meters to each bound of their gallop
      bound: 0.42,          // …and how high it takes them (m)
      jump: 4.7,            // how high they jump the walls (m)
      most: 21,             // never further in front of him than this (m), so he can always see them
      // color: its bridle and its blanket. lane: how far left of the middle of the road (m). grid: how far in front of him it
      // lines up. gaps: [how far round he is (m), how far in front of him it is (m)], …
      // after: where it pulls up at the finish, from where he stops
      field: [
        { color: 'blue', lane: -3.4, grid: 10, gaps: [[0, 12], [60, 13], [110, 7], [150, -5], [220, -14], [590, -16]], after: -9 },
        { color: 'yellow', lane: 3.4, grid: 10, gaps: [[0, 13], [110, 15], [180, 9], [235, -5], [310, -15], [590, -20]], after: -10 },
        { color: 'red', lane: -5.9, grid: 13, gaps: [[0, 16], [180, 17], [245, 8], [300, -4], [355, -5], [420, 9], [470, 8], [520, -5], [590, -12]], after: -15 },
        { color: 'green', lane: 5.9, grid: 13, gaps: [[0, 18], [200, 19], [320, 15], [464, 18], [530, 11], [582, -2.5], [590, -3]], after: -16 },
      ],
    },
    // the camera, where it differs from cam below: further back and higher, to see
    // the horses either side of him
    cam: { dist: 7.6, rise: 1.0, lookAhead: 6, turnSwing: 0, fogStart: 170, fogEnd: 700 },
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
  },                        // (the puffs are the same for all three trains)

  // ---- the yellow train: the tallest, so its camera rides highest
  yellow: {
    camHeight: 2.2, camLookUp: 1.0,                   // as for the red train
    lampIntensity: 46, lampRange: 10, lampAhead: 3.0, // the glow on the tiles ahead
  },

  // ---- the blue train, with the roof that goes up and down
  blue: {
    camHeight: 2.25, camLookUp: 1.0,                  // as for the red train
    lampIntensity: 42, lampRange: 10, lampAhead: 3.0, // the glow on the tiles ahead
    travel: 0.24,           // how far down the roof can be pushed (m)
    push: 4.2,              // how hard each tap pushes it down
    pump: 4.4,              // how hard it pumps by itself as the train rolls along (0 = only on taps)
  },

  // ---- sounds
  sound: {
    tapLength: 1.0,         // seconds one tap's sound lasts: the car's rev, the train's big chuff
    songVolume: 0.4,        // how loud the red toy train's song plays from the train's first tap to the finish line (0 = off, 1 = as loud as a voice)
    crashVolume: 0.9,       // how loud the crash is when a wall bursts
  },

  // ---- the drivers
  characters: {
    // what the screen calls each of them when he picks them
    names: { guy: 'GUY', baby: 'BABY', boy: 'BABY DYLAN', dog: 'DOG' },
    walkSpeed: 1.7,         // how fast they walk (m/s; they're about 0.7 tall)
    stride: 0.2,            // meters per step
    waddle: 0.2,            // how far they rock from side to side as they walk (radians)
    waddleUp: 0.05,         // …and how high each step bounces (m)
    cheerUp: 0.2,           // how high they jump up and down when they're happy (m)
    cheerBeat: 0.42,        // seconds per jump
  },

  // ---- the screens before a race: title → driver → vehicle → level
  screens: {
    fly: 1.7,               // seconds for the camera to come down from the title to the drivers
    glide: 1.1,             // …and to move on from one screen to the next
    settle: 0.6,            // taps on a screen that has only just appeared are ignored for this long,
                            // so a flurry of taps can't race through them all
    wall: 6,                // the wall of magnet tiles behind them stands this far past the start line (m)…
    wallDim: 0.62,          // …and this bright (1 = as bright as the creatures; lower = the characters stand out more)
  },
  who: {
    react: 1.5,             // the picked driver jumps for joy at least this long (longer if his line is)
  },
  pick: {
    // what the screen calls each vehicle when he picks it
    names: { car: 'BLUE CAR', train: 'RED TRAIN', yellow: 'YELLOW TRAIN', blue: 'BLUE TRAIN' },
    spin: 0.5,              // how fast the vehicles turn on their spots (radians/s)
    react: 1.3,             // seconds of flashing/tooting before the ride sets up
    leave: 1.4,             // seconds for the trap doors to swallow the others while the
                            // chosen one rides its ring to the start line
  },
  // the levels, in order. card: the color behind the face on its card. (One without
  // `ready` would show as a "?" that shakes its head when he taps it: a place to keep
  // for another one.)
  levels: [
    { id: 'stego', name: 'STEGOSAURUS', ready: true, card: '#ffd84a' },
    { id: 'barn', name: 'BARN', ready: true, card: '#7fd0ff' },
    { id: 'oval', name: 'RACE TRACK', ready: true, card: '#8fe07a' },
  ],
  level: {
    breakAfter: 0.45,       // seconds after he picks a level before the wall of tiles breaks apart…
    hold: 2.2,              // …and before the camera flies off (so he sees the level through the falling tiles)
  },

  // ---- getting in: the driver walks up and hops in, then the light counts down.
  // (A tap meanwhile only makes them hurry.)
  board: {
    from: -1.7,             // where they wait, meters along from the start line (− = behind it)…
    side: 1.1,              // …and how far to the left of the vehicle's middle
    up: 1.25,               // how high they jump to get in (m)
    dur: 0.65,              // seconds in the air
    settle: 0.6,            // seconds sitting there, while the light swings down, before it counts
    hurry: 2.2,             // a tap makes them go this many times faster
  },

  // ---- the intro: the creature comes alive before every ride
  // While he waits at the start line, the creature stands with its head up and
  // its mouth shut. Then, in order (seconds):
  //   hold → the camera flies up and all the way round the creature while it
  //   wags its tail, backing off as far as it must to fit the whole creature on
  //   the screen → it ROARS (head shakes, a rainbow wave runs from its head to
  //   the tip of its tail) → it opens wide and lowers its head until the jaw
  //   lies on the floor → the camera swoops down behind him, and the
  //   driver hops in and the street light counts 3, 2, 1.
  // A tap skips straight to the swoop (but not in the first `skipAfter` s of
  // the flight, so the taps that picked the level don't skip it by accident).
  intro: {
    holdAgain: 0.5,         // pause before flying off on "ride again" (picking a level uses level.hold)
    circle: 8,              // the camera's full trip round the creature (longer = slower)
    circleUp: 30,           // how high it looks down from on the way round (degrees; 0 = level, 90 = from
                            // straight above)
    circleFill: 0.94,       // how much of the screen the whole creature fills on the way round (above 1
                            // it's bigger, but its ends run off the sides)
    wag: { size: 13, rate: 0.7, length: 80 }, // the tail wagging meanwhile: how far the tip swings each way (m),
                            // swings per second, and how much of the tail joins in (from the tip, m)
    roar: 1.7,              // the roar: mouth wide, head shaking
    lower: 2.2,             // opening up and lowering the head to the floor
    swoop: 1.4,             // the camera swooping down behind his vehicle (then the countdown, below)
    skipAfter: 0.4,         // taps can't skip until this long after the camera starts to fly
                            // (make it 99 to make the intro unskippable)
    skipSwoop: 0.8,         // after a skip, how quickly the camera gets behind him
    headUp: 12,             // how far the head is raised while he waits (degrees)
    roarUp: 26,             // …and how far it rears up as it roars
    waveSpeed: 210,         // how fast the roar's rainbow runs down the body (m/s)
    // how far the camera can see while it's up high showing the whole creature
    // (in the ride it's cam.fogStart → cam.fogEnd)
    fogStart: 480, fogEnd: 1100,
  },

  // ---- 3, 2, 1, GO: the street light that starts every race. Red shows 3,
  // then 2; yellow shows 1; green says GO, and from then on a tap drives.
  // (Taps before that rev the engine on the spot.)
  countdown: {
    beat: 0.9,              // seconds each number stays up
    lead: 0.15,             // a breath before the 3, after the camera swoops in behind him…
    leadAgain: 0.6,         // …and after the start-over button, while the light swings down
    green: 0.9,             // how long the green light stays before it swings away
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
    outAfter: 0.25,         // seconds after the vehicle stops before the driver jumps out…
    outUp: 1.3,             // …how high (m)…
    outAhead: 0.9,          // …and where to: meters ahead of the vehicle's middle…
    outSide: 1.15,          // …and to its left
    camDist: 6.2,           // the camera comes this close to see the party (m)…
    camHeight: 2.1,         // …at this height…
    camLookUp: -0.6,        // …aiming this high at the creature's tail behind (lower = the party
                            // stands higher on the screen, clear of the buttons)…
    camAcross: -1.4,        // …and this far to the side, so both of them are in the middle
    lamps: 0.3,             // the headlamps dim to this much, or they'd dazzle the camera in front
    voiceAfter: 1.2,        // the driver's line waits this long after the happy roar starts
    buttonsAfter: 3.2,      // seconds after the vehicle stops before the four buttons appear
  },
};

// Apply the chosen size: its numbers join the rest of stego's. On the phone,
// ?size=… in the address picks another, just for that visit.
{
  const st = CFG.stego;
  const asked = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('size') : null;
  st.size = asked && st.sizes[asked] ? asked : st.size;
  const { checkpoints, ...rest } = st.sizes[st.size];
  Object.assign(st, rest);
  if (checkpoints) CFG.course.checkpoints = checkpoints;
}
