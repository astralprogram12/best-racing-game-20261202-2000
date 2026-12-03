// Cinderline GP — main.js
// Top-level game loop, scene transitions (garage -> standing start -> race
// -> finish) and the deterministic ?shot= scene staging behind the four
// screenshots. Fixed 1/60 s steps with an accumulator; the renderer draws
// every animation frame. A shot scene freezes a staged frame and sets
// window.__shotReady so the screenshot run knows the frame is ready.

import { buildTrackGeometry, sampleTrackSpline, nearestOnTrack, TRACK_CATALOG } from './tracks.js';
import { buildGrid, CAR_CATALOG } from './cars.js';
import { stepCarPhysics, applySlipstreamDraft, resolveTrackAndCarCollisions, kmhToUnits, unitsToKmh } from './physics.js';
import { createAiField, computeAiControl } from './ai-drivers.js';
import { createRaceState, placeCarsOnGrid, stepStartLights, updateLapAndStandings, buildFinishClassification, formatLapTime } from './race-state.js';
import { createRaceRenderer, renderRaceFrame, addSkidMark, addSmokePuff, addSmokePlume, addSparkBurst } from './renderer.js';
import { syncRaceHud, renderStartLightsHud, showFinishClassification, hideFinishOverlay, bindGaragePicker, showGarage, announceStatus } from './hud.js';
import { createInputController, sampleDriverInput } from './input.js';
import { createRaceAudio, resumeRaceAudio, updateEngineAndTireAudio, playStartLightTone, playFinishChime } from './audio.js';

const STEP = 1 / 60;

/** Deterministic RNG (mulberry32) for ?seed and AI jitter. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Place a car at an arc-length with a lateral offset and a speed. */
function placeCarAt(car, track, s, lateral, speedKmh, lap) {
  const p = sampleTrackSpline(track, s);
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  car.x = p.x + nx * lateral;
  car.y = p.y + ny * lateral;
  car.angle = p.angle;
  const v = kmhToUnits(speedKmh);
  car.vx = Math.cos(p.angle) * v;
  car.vy = Math.sin(p.angle) * v;
  car.speed = v;
  car.s = s;
  car.lap = lap;
  car.distance = (lap - 1) * track.length + s;
  car.prevS = s;
  car.nextCheckpoint = 1;
  car.lapStart = 0;
  car.bestLap = 0;
  car.finished = false;
}

/** Seed skid marks along a bend (for the cover and drift shots). */
function seedSkidArc(renderer, track, s0, s1, lateral, count) {
  for (let i = 0; i < count; i++) {
    const s = s0 + (s1 - s0) * (i / count);
    const p = sampleTrackSpline(track, s);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    const x = p.x + nx * lateral;
    const y = p.y + ny * lateral;
    const p2 = sampleTrackSpline(track, s + 26);
    const x2 = p2.x + (-Math.sin(p2.angle)) * lateral;
    const y2 = p2.y + Math.cos(p2.angle) * lateral;
    addSkidMark(renderer, x, y, x2, y2);
  }
}

/** Arc-length of the sharpest corner on a track (its hairpin). */
function sharpestCornerS(track) {
  let best = 0, bestCurv = 0;
  for (const s of track.samples) {
    if (Math.abs(s.curv) > bestCurv) { bestCurv = Math.abs(s.curv); best = s.dist; }
  }
  return best;
}

/**
 * Stage a deterministic screenshot scene (cover / start / race / finish).
 * Places cars, seeds effects, frames the camera and freezes the race.
 */
export function stageShotScene(game, name) {
  const { renderer } = game;
  const shot = name === 'start' ? 'start' : name === 'race' ? 'race' : name === 'finish' ? 'finish' : 'cover';
  let track, cars, raceState;
  if (shot === 'cover') {
    // HARBOR DOCKYARD DUSK, tight zoom: 4 cars mid-apex under amber
    // floodlights, headlight cones overlapping, brake lights glowing,
    // drift smoke and an Apex Exit Surge ribbon across dark asphalt.
    track = buildTrackGeometry('harbor');
    cars = buildGrid('kodiak');
    raceState = createRaceState(track, cars);
    placeCarsOnGrid(track, cars);
    game.track = track; game.cars = cars; game.raceState = raceState;
    game.renderer = createRaceRenderer(game.canvas, track);
    const r = game.renderer;
    const player = raceState.playerCar;
    const L = track.length;
    // Sharpest Harbor corner (48% of the lap): player at 25-degree slip,
    // Lap 3, 118 km/h, braking, surge firing out of the apex.
    const hairpinS = L * 0.48;
    placeCarAt(player, track, hairpinS, -8, 118, 3);
    player.angle += 0.44;
    player.slipAngle = 0.44;
    player.drifting = true;
    player.position = 2;
    player.braking = true;
    player.apexSurge = 1;
    const rivals = cars.filter((c) => !c.isPlayer);
    placeCarAt(rivals[0], track, hairpinS + 60, 30, 121, 3); rivals[0].position = 1; rivals[0].braking = true;
    placeCarAt(rivals[1], track, hairpinS - 90, -40, 112, 3); rivals[1].position = 3;
    placeCarAt(rivals[2], track, hairpinS - 200, 20, 108, 3); rivals[2].position = 4;
    placeCarAt(rivals[3], track, hairpinS - 280, -20, 104, 3); rivals[3].position = 5;
    placeCarAt(rivals[4], track, hairpinS - 330, 30, 100, 3); rivals[4].position = 6;
    // A rival scraping the outside container barrier, throwing sparks.
    rivals[1].scraping = true;
    rivals[1].braking = true;
    addSparkBurst(r, rivals[1].x + 60, rivals[1].y - 30, 0.5);
    addSparkBurst(r, rivals[1].x + 50, rivals[1].y - 20, 2.4);
    // Heat burst at the player's exhaust (the surge firing).
    addSparkBurst(r, player.x - Math.cos(player.angle) * 55, player.y - Math.sin(player.angle) * 55, player.angle + Math.PI);
    // Dual skid ribbons through the apex + thick drift smoke plumes.
    seedSkidArc(r, track, hairpinS - 260, hairpinS + 40, -8, 16);
    addSmokePlume(r, player.x - 50, player.y + 26, player.angle, 6, 8);
    addSmokePlume(r, rivals[0].x - 40, rivals[0].y + 20, rivals[0].angle, 4, 7);
    // Amber floodlight pools over the apex and the water edge.
    track.features.push({ kind: 'glow', x: player.x, y: player.y, rx: 430, ry: 310, color: '255,170,60' });
    track.features.push({ kind: 'glow', x: rivals[0].x + 120, y: rivals[0].y - 80, rx: 320, ry: 240, color: '255,190,90' });
    raceState.raceTime = 168.4;
    player.lastLap = 55.2; player.bestLap = 54.9;
    // Camera recentred on the pack (not just the player) so the whole
    // six-car battle fits the tighter 1.40x frame with margin.
    r.camera.x = player.x + 35;
    r.camera.y = player.y - 100;
    r.camera.scale = 1.40;
  } else if (shot === 'start') {
    // SALTFLAT NEEDLE launch, 1 second off the line: lights just out,
    // wheelspin smoke at every rear tyre, golden salt in high contrast.
    track = buildTrackGeometry('saltflat');
    cars = buildGrid('kodiak');
    raceState = createRaceState(track, cars);
    placeCarsOnGrid(track, cars);
    game.track = track; game.cars = cars; game.raceState = raceState;
    game.renderer = createRaceRenderer(game.canvas, track);
    const r = game.renderer;
    raceState.phase = 'countdown';
    raceState.lights = 5;
    raceState.raceTime = 1.0;
    const player = raceState.playerCar;
    player.position = 4;
    // One second off the line: every car ~55 units past its grid slot,
    // already rolling at launch speed with wheelspin smoke behind.
    for (const car of cars) {
      const near = nearestOnTrack(track, car.x, car.y);
      placeCarAt(car, track, near.s + 55, near.side, 96, 1);
      car.throttle = 1;
      const bx = car.x - Math.cos(car.angle) * 46;
      const by = car.y - Math.sin(car.angle) * 46;
      addSmokePlume(r, bx, by, car.angle, 5, 7);
    }
    // The player (P4) sits in the slipstream of the car ahead (same
    // column, one row up), so the airflow arcs read on the launch.
    player.slipstream = true;
    player.draftTarget = cars[1];
    player.draft = 0.6;
    const first = cars[0];
    r.camera.x = first.x + 230;
    r.camera.y = first.y - 60;
    r.camera.scale = 1.40;
  } else if (shot === 'race') {
    // SAFFRON SWITCHBACK battle: a tight canyon hairpin at the closer
    // zoom, track + cliffs + kerbs filling the frame, dust and drift
    // plumes, the pack wheel-to-wheel through the Kiln Hairpin.
    track = buildTrackGeometry('saffron');
    cars = buildGrid('vipera');
    raceState = createRaceState(track, cars);
    placeCarsOnGrid(track, cars);
    game.track = track; game.cars = cars; game.raceState = raceState;
    game.renderer = createRaceRenderer(game.canvas, track);
    const r = game.renderer;
    const player = raceState.playerCar;
    const L = track.length;
    const hairpinS = sharpestCornerS(track);
    // Player exits the Kiln Hairpin at 132 km/h, Lap 2, P2, slight slip.
    placeCarAt(player, track, hairpinS, -10, 132, 2);
    player.angle += 0.3;
    player.slipAngle = 0.3;
    player.drifting = true;
    player.position = 2;
    player.braking = true;
    player.apexSurge = 1;
    const rivals = cars.filter((c) => !c.isPlayer);
    placeCarAt(rivals[0], track, hairpinS + 70, 26, 138, 2); rivals[0].position = 1; rivals[0].braking = true;
    placeCarAt(rivals[1], track, hairpinS - 100, -38, 126, 2); rivals[1].position = 3;
    placeCarAt(rivals[2], track, hairpinS - 220, 22, 120, 2); rivals[2].position = 4;
    placeCarAt(rivals[3], track, hairpinS - 300, -24, 114, 2); rivals[3].position = 5;
    placeCarAt(rivals[4], track, hairpinS - 340, 28, 108, 2); rivals[4].position = 6;
    // Dust and drift plumes off the rear tyres through the hairpin.
    seedSkidArc(r, track, hairpinS - 320, hairpinS + 60, -10, 16);
    addSmokePlume(r, player.x - 46, player.y + 22, player.angle, 6, 9);
    addSmokePlume(r, rivals[1].x - 40, rivals[1].y - 18, rivals[1].angle, 4, 8);
    // Heat burst at the player's exhaust as the surge fires.
    addSparkBurst(r, player.x - Math.cos(player.angle) * 55, player.y - Math.sin(player.angle) * 55, player.angle + Math.PI);
    raceState.raceTime = 71.6;
    player.lastLap = 35.4; player.bestLap = 35.1;
    // Camera recentred on the pack (not just the player) so the whole
    // six-car battle fits the tighter 1.40x frame with margin.
    r.camera.x = player.x - 40;
    r.camera.y = player.y - 80;
    r.camera.scale = 1.40;
  } else {
    track = buildTrackGeometry('saffron');
    cars = buildGrid('vipera');
    raceState = createRaceState(track, cars);
    placeCarsOnGrid(track, cars);
    game.track = track; game.cars = cars; game.raceState = raceState;
    game.renderer = createRaceRenderer(game.canvas, track);
    const r = game.renderer;
    const player = raceState.playerCar;
    const L = track.length;
    // Player crosses the gantry in P1, 0.24s ahead of P2, Lap 3 done.
    placeCarAt(player, track, 40, -14, 226, 3);
    player.position = 1;
    player.finished = true;
    player.finishTime = 104.24;
    player.totalTime = 104.24;
    player.bestLap = 33.9;
    const rivals = cars.filter((c) => !c.isPlayer);
    placeCarAt(rivals[0], track, L - 26, 16, 224, 3);
    rivals[0].finished = true; rivals[0].finishTime = 104.48; rivals[0].totalTime = 104.48; rivals[0].bestLap = 34.1; rivals[0].position = 2;
    placeCarAt(rivals[1], track, L - 120, -34, 218, 3);
    rivals[1].finished = true; rivals[1].finishTime = 105.9; rivals[1].totalTime = 105.9; rivals[1].bestLap = 34.6; rivals[1].position = 3;
    placeCarAt(rivals[2], track, L - 260, 28, 210, 3);
    rivals[2].finished = true; rivals[2].finishTime = 106.8; rivals[2].totalTime = 106.8; rivals[2].bestLap = 35.2; rivals[2].position = 4;
    placeCarAt(rivals[3], track, L - 420, -22, 204, 3);
    rivals[3].finished = true; rivals[3].finishTime = 108.3; rivals[3].totalTime = 108.3; rivals[3].bestLap = 35.8; rivals[3].position = 5;
    placeCarAt(rivals[4], track, L - 580, 12, 198, 3);
    rivals[4].finished = true; rivals[4].finishTime = 109.7; rivals[4].totalTime = 109.7; rivals[4].bestLap = 36.4; rivals[4].position = 6;
    raceState.raceTime = 104.24;
    raceState.phase = 'finish';
    // Checkered confetti across the stripe.
    for (let i = 0; i < 40; i++) {
      const p = sampleTrackSpline(track, (i * 37) % 200 - 60);
      addSmokePuff(r, p.x + (i % 7 - 3) * 40, p.y + (i % 5 - 2) * 44, 6);
    }
    const fp = sampleTrackSpline(track, 0);
    r.camera.x = fp.x + 120;
    r.camera.y = fp.y - 40;
    r.camera.scale = 1.05;
    const results = buildFinishClassification(raceState, cars);
    showFinishClassification(results, () => {});
  }
  raceState.phase = shot === 'finish' ? 'finish' : 'shot';
  // One HUD sync so the corner pills show the staged LAP / POS / speed.
  syncRaceHud({ raceState });
  if (shot === 'start') renderStartLightsHud({ lights: 5, phase: 'countdown', go: true });
  game.shotReady = true;
  window.__shotReady = true;
}

/** Start a race session on a track with a car class. */
export function startRaceSession(game, trackId, carId) {
  const track = buildTrackGeometry(trackId);
  const cars = buildGrid(carId);
  const raceState = createRaceState(track, cars);
  placeCarsOnGrid(track, cars);
  game.track = track;
  game.cars = cars;
  game.raceState = raceState;
  game.renderer = createRaceRenderer(game.canvas, track);
  game.ai = createAiField(track, carId);
  cars.filter((c) => !c.isPlayer).forEach((car, i) => { car.ai = game.ai[i]; });
  raceState.phase = 'countdown';
  raceState.lightsTime = 0;
  raceState.raceTime = 0;
  hideFinishOverlay();
  announceStatus(`${track.name}: ${raceState.playerCar.name}. Lights in 3, 2, 1.`);
}

/** One fixed step of the live race. */
function stepRace(game, dt) {
  const { track, cars, raceState } = game;
  const player = raceState.playerCar;
  if (raceState.phase === 'countdown') {
    const go = stepStartLights(raceState, dt);
    renderStartLightsHud({ lights: raceState.lights, phase: 'countdown', go: false });
    if (go) {
      playStartLightTone(game.audio, true);
      renderStartLightsHud({ lights: 0, phase: 'race', go: true });
      setTimeout(() => renderStartLightsHud({ lights: 0, phase: 'race', go: false }), 900);
    } else if (raceState.lights > 0 && Math.floor(raceState.lightsTime / 0.7) !== Math.floor((raceState.lightsTime - dt) / 0.7)) {
      playStartLightTone(game.audio, false);
    }
    return;
  }
  if (raceState.phase !== 'race') return;
  raceState.raceTime += dt;
  const input = sampleDriverInput(game.input, player, game.renderer.camera);
  if (input.actions.restart) { startRaceSession(game, track.id, player.id); return; }
  if (input.actions.pause) { game.paused = true; showGarage(); return; }
  if (input.actions.carSwap) {
    const ids = CAR_CATALOG.map((c) => c.id);
    const idx = ids.indexOf(player.id);
    const next = ids[(idx + 1) % ids.length];
    startRaceSession(game, track.id, next);
    return;
  }
  if (input.actions.toggleMouse) announceStatus(game.input.mouseSteer ? 'Mouse steer on.' : 'Mouse steer off.');
  applySlipstreamDraft(player, cars, dt);
  stepCarPhysics(player, input, track, dt);
  for (const car of cars) {
    if (car.isPlayer) continue;
    const ctrl = computeAiControl(car, cars, track, raceState);
    applySlipstreamDraft(car, cars, dt);
    stepCarPhysics(car, ctrl, track, dt);
  }
  resolveTrackAndCarCollisions(cars, track);
  updateLapAndStandings(raceState, cars, track);
  // Effects from car state: skid ribbons, smoke, sparks, surge bursts.
  for (const car of cars) {
    const rearX = car.x - Math.cos(car.angle) * (car.length / 2 - 8);
    const rearY = car.y - Math.sin(car.angle) * (car.length / 2 - 8);
    if (car.drifting && car.speed > 20) {
      if (car.prevRearX !== undefined) {
        addSkidMark(game.renderer, car.prevRearX, car.prevRearY, rearX, rearY);
      }
      if (Math.abs(car.slipAngle) > 0.28) addSmokePuff(game.renderer, rearX, rearY, 9 + Math.abs(car.slipAngle) * 14);
    }
    // Apex Exit Surge firing: one heat burst of sparks at the exhaust.
    if (car.apexSurge > 0.9 && !car.surgeBurst) {
      car.surgeBurst = true;
      addSparkBurst(game.renderer, rearX, rearY, car.angle + Math.PI);
    }
    if (car.apexSurge < 0.3) car.surgeBurst = false;
    if (car.scraping) addSparkBurst(game.renderer, car.x + Math.cos(car.angle + 1.2) * 30, car.y + Math.sin(car.angle + 1.2) * 30, car.angle);
    car.prevRearX = rearX;
    car.prevRearY = rearY;
  }
  updateEngineAndTireAudio(game.audio, player);
  // Finish: player done -> short cooldown, then the classification.
  if (player.finished && raceState.finishDelay === undefined) {
    raceState.finishDelay = 6;
    playFinishChime(game.audio);
  }
  if (raceState.finishDelay !== undefined) {
    raceState.finishDelay -= dt;
    const allDone = cars.every((c) => c.finished);
    if (raceState.finishDelay <= 0 || allDone) {
      raceState.phase = 'finish';
      raceState.results = buildFinishClassification(raceState, cars);
      showFinishClassification(raceState.results, (action) => {
        if (action === 'race-again') startRaceSession(game, track.id, player.id);
        else showGarage();
      });
      announceStatus(`Race complete. ${player.driver || player.name} finished P${player.position}.`);
    }
  }
}

/** Boot the game: garage, loop, and ?seed / ?shot handling. */
export function bootRaceGame() {
  const canvas = document.getElementById('race-canvas');
  const params = new URLSearchParams(window.location.search);
  const seed = parseInt(params.get('seed') || '1', 10) || 1;
  const rng = mulberry32(seed);
  const game = {
    canvas, rng,
    track: null, cars: [], raceState: null, renderer: null, ai: [],
    input: createInputController(canvas),
    audio: createRaceAudio(),
    paused: false,
    shotReady: false,
  };
  // First gesture unlocks audio.
  window.addEventListener('pointerdown', () => resumeRaceAudio(game.audio), { once: true });
  window.addEventListener('keydown', () => resumeRaceAudio(game.audio), { once: true });
  const shot = params.get('shot');
  if (shot) {
    stageShotScene(game, shot);
  } else {
    // Garage first; URL params can skip it for testing.
    const trackId = params.get('track');
    const carId = params.get('car');
    if (trackId && TRACK_CATALOG.some((t) => t.id === trackId)) {
      startRaceSession(game, trackId, carId || 'vipera');
    } else {
      bindGaragePicker(({ trackId: t, carId: c }) => startRaceSession(game, t, c));
    }
  }
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (game.raceState && game.raceState.phase !== 'shot' && game.raceState.phase !== 'finish' && !game.paused) {
      acc += dt;
      while (acc >= STEP) {
        stepRace(game, STEP);
        acc -= STEP;
      }
    }
    if (game.renderer && game.raceState) {
      renderRaceFrame(game.renderer, { cars: game.cars, raceState: game.raceState, dt });
      if (game.raceState.phase === 'race' || game.raceState.phase === 'countdown') syncRaceHud({ raceState: game.raceState });
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return game;
}

// Boot when the page loads.
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootRaceGame);
  else bootRaceGame();
}
