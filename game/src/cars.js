// Cinderline GP — cars.js
// The three playable car classes: distinct silhouettes, palettes and
// handling profiles. A car's top speed is in km/h; the physics converts
// to world units per second (1 unit = 0.5 m, so units/s = kmh / 1.8).

export const CAR_CATALOG = [
  {
    id: 'vipera',
    name: 'Vipera-4',
    tag: 'OPEN-WHEEL DART',
    body: '#ff3b30',
    accent: '#f5f1e6',
    trim: '#1d212b',
    silhouette: 'openwheel',
    topSpeed: 248,
    accel: 96,
    brake: 210,
    grip: 1.22,
    turn: 2.55,
    drift: 0.55,
    slip: 0.30,
    desc: 'Highest corner grip, razor turn-in, lower top speed. Snaps into a spin if braked mid-turn.',
  },
  {
    id: 'kodiak',
    name: 'Kodiak GT',
    tag: 'WIDEBODY WEDGE',
    body: '#2f80ed',
    accent: '#f2b705',
    trim: '#10131a',
    silhouette: 'wedge',
    topSpeed: 272,
    accel: 82,
    brake: 195,
    grip: 1.0,
    turn: 2.1,
    drift: 0.85,
    slip: 0.42,
    desc: 'Heavy momentum, highest top speed and slipstream pull. Rewards early braking and power-slide exits.',
  },
  {
    id: 'mantis',
    name: 'Mantis Evo',
    tag: 'TWIN-BOOM PROTOTYPE',
    body: '#a8f028',
    accent: '#10131a',
    trim: '#f5f1e6',
    silhouette: 'prototype',
    topSpeed: 258,
    accel: 104,
    brake: 205,
    grip: 1.1,
    turn: 2.35,
    drift: 0.7,
    slip: 0.36,
    desc: 'Balanced aero downforce, fastest low-gear corner exit, nimble through chicanes.',
  },
];

/** Six distinct drivers, one per grid slot (slot 3 is the player). The
 * results table shows the driver name paired with the car class, so two
 * drivers in the same class never share a name. */
export const DRIVER_NAMES = ['L. MORETTI', 'D. KOVAC', 'S. ADEYEMI', 'J. LINDQVIST', 'A. RYU', 'T. MARSH'];

/** Handling profile (cloned) for a car id. */
export function getCarHandlingProfile(carId) {
  const spec = CAR_CATALOG.find((c) => c.id === carId) || CAR_CATALOG[0];
  return {
    id: spec.id, name: spec.name, tag: spec.tag,
    body: spec.body, accent: spec.accent, trim: spec.trim, silhouette: spec.silhouette,
    topSpeed: spec.topSpeed, accel: spec.accel, brake: spec.brake,
    grip: spec.grip, turn: spec.turn, drift: spec.drift, slip: spec.slip,
  };
}

/** A live car entity on the grid. `gridSlot` is its starting slot (0-5). */
export function createCarEntity(spec, gridSlot, isPlayer) {
  return {
    id: spec.id,
    name: spec.name,
    driver: DRIVER_NAMES[gridSlot] || 'DRIVER',
    isPlayer: !!isPlayer,
    gridSlot,
    // Pose (world units, radians; 0 = east, positive = clockwise on screen).
    x: 0, y: 0, angle: 0,
    // Velocity vector in world units per second (physics splits it).
    vx: 0, vy: 0,
    // Handling profile (set by the session when the car is placed).
    profile: getCarHandlingProfile(spec.id),
    grip: spec.grip,
    // Race progress: arc-length along the centreline plus laps.
    s: 0, lap: 1, progress: 0,
    nextCheckpoint: 1,
    // Driving state.
    steer: 0, throttle: 0, braking: false, handbrake: false,
    slipAngle: 0, drifting: false, offTrack: false, scraping: false,
    apexSurge: 0, slipstream: false, draft: 0,
    // Timing.
    lapStart: 0, lastLap: 0, bestLap: 0, totalTime: 0, finished: false,
    finishTime: 0, position: gridSlot + 1,
    // Effects bookkeeping (renderer reads these).
    skidAccum: 0, smokeAccum: 0, sparkAccum: 0,
    // Dimensions in world units (rendered ~74x38px at 1280x800).
    length: 92, width: 46,
  };
}

/** The six-car grid: player plus five rivals, mixed classes, staggered. */
export function buildGrid(playerCarId) {
  const order = ['vipera', 'kodiak', 'mantis', 'kodiak', 'vipera', 'mantis'];
  const cars = [];
  const playerSlot = 3;
  for (let slot = 0; slot < 6; slot++) {
    const id = slot === playerSlot ? playerCarId : order[slot];
    const spec = CAR_CATALOG.find((c) => c.id === id) || CAR_CATALOG[0];
    cars.push(createCarEntity(spec, slot, slot === playerSlot));
  }
  return cars;
}

/** Rival colour for HUD dots and the minimap (distinct per grid slot). */
export function slotColor(slot) {
  return ['#ff3b30', '#2f80ed', '#a8f028', '#ffb800', '#ff5ec4', '#7ee7ff'][slot % 6];
}
