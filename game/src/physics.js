// Cinderline GP — physics.js
// Arcade bicycle + slip-angle model with longitudinal weight transfer.
// Early braking before a turn-in loads front grip (crisp rotation and an
// Apex Exit Surge on the way out); braking late inside the turn washes the
// car wide toward the gravel. One world unit is half a metre, so a speed
// in world units per second reads as kmh = speed * 1.8.

import { nearestOnTrack, classifyTrackSurface } from './tracks.js';

/** World units per second for a km/h speed (1 unit = 0.5 m). */
export function kmhToUnits(kmh) {
  return kmh / 1.8;
}

/** km/h for a speed in world units per second. */
export function unitsToKmh(units) {
  return units * 1.8;
}

/** Safe corner speed (world units/s) for a curvature and grip level. */
function safeCornerSpeed(curv, grip) {
  const radius = 1 / Math.max(0.0004, Math.abs(curv));
  return Math.sqrt(grip * 28 * radius);
}

/**
 * What the road ahead demands: the sharpest curvature in the next 320
 * units, its safe speed, and how far away the corner is.
 */
export function evaluateCornerBraking(car, track) {
  const near = nearestOnTrack(track, car.x, car.y);
  let worstCurv = 0;
  let worstDist = 320;
  for (let d = 0; d <= 320; d += 20) {
    const p = nearestOnTrack(track, car.x + Math.cos(car.angle) * d, car.y + Math.sin(car.angle) * d);
    if (Math.abs(p.curv) > Math.abs(worstCurv)) {
      worstCurv = p.curv;
      worstDist = d;
    }
  }
  const vSafe = safeCornerSpeed(worstCurv, car.grip || 1);
  return { curv: worstCurv, vSafe, cornerDist: worstDist, s: near.s };
}

/**
 * Advance one car one fixed step. `input` is { throttle, brake, steer,
 * handbrake } with throttle/brake in [0,1] and steer in [-1,1].
 */
export function stepCarPhysics(car, input, track, dt) {
  const profile = car.profile || { topSpeed: 250, accel: 90, brake: 200, grip: 1, turn: 2.2, drift: 0.7, slip: 0.35 };
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  // Split velocity into forward and lateral components.
  let fwd = car.vx * fx + car.vy * fy;
  let lat = -car.vx * fy + car.vy * fx;
  const surface = classifyTrackSurface(track, car.x, car.y);
  car.offTrack = surface === 'gravel' || surface === 'wall';
  car.surface = surface;

  // Longitudinal: engine, brake, drag, surface drag.
  const topUnits = kmhToUnits(profile.topSpeed);
  const accel = kmhToUnits(profile.accel);
  const brake = kmhToUnits(profile.brake);
  if (input.throttle > 0 && fwd < topUnits) {
    const nearTop = 1 - Math.max(0, fwd / topUnits);
    fwd += accel * input.throttle * (0.35 + 0.65 * nearTop) * dt;
    if (car.apexSurge > 0) fwd += accel * 0.35 * car.apexSurge * dt;
    if (car.slipstream) fwd += accel * 0.22 * dt;
  }
  if (input.brake > 0) {
    if (fwd > 2) fwd -= brake * input.brake * dt;
    else fwd = Math.max(-kmhToUnits(42), fwd - brake * 0.35 * input.brake * dt);
  }
  const drag = car.offTrack ? 0.9 : 0.14;
  fwd -= fwd * drag * dt;
  if (surface === 'gravel') fwd -= fwd * 1.4 * dt;

  // Cornering: early braking earns the Apex Exit Surge; late braking
  // inside the corner washes the car wide (understeer).
  const corner = evaluateCornerBraking(car, track);
  car.corner = corner;
  const brakingEarly = input.brake > 0.25 && corner.cornerDist > 120 && fwd <= corner.vSafe * 1.12;
  const brakingLate = corner.cornerDist <= 90 && Math.abs(corner.curv) > 0.0012 && fwd > corner.vSafe * 1.15;
  if (brakingEarly) car.earlyBrake = 1;
  if (brakingLate) {
    car.understeer = 1;
    lat += (Math.sign(corner.curv) || 1) * fwd * 0.35 * dt;
  }
  if (car.earlyBrake > 0 && Math.abs(corner.curv) < 0.0009 && fwd > kmhToUnits(60)) {
    car.apexSurge = 1;
    car.earlyBrake = 0;
  }
  car.apexSurge = Math.max(0, car.apexSurge - dt * 0.8);
  car.earlyBrake = Math.max(0, (car.earlyBrake || 0) - dt * 0.25);
  car.understeer = Math.max(0, (car.understeer || 0) - dt * 0.6);

  // Steering: yaw rate grows with speed, scaled by grip; understeer halves it.
  const speedFactor = Math.min(1, Math.abs(fwd) / kmhToUnits(70));
  const steerRate = profile.turn * profile.grip * speedFactor * (fwd >= 0 ? 1 : -1);
  const under = car.understeer > 0 ? 0.45 : 1;
  car.angle += input.steer * steerRate * under * dt;
  car.steer = input.steer;

  // Lateral grip: strong normally, weak while handbraking or drifting.
  const drifting = input.handbrake || Math.abs(lat) > kmhToUnits(24);
  const gripLat = drifting ? 1.6 * profile.drift : 7.5 * profile.grip;
  lat *= Math.exp(-gripLat * dt);
  if (input.handbrake) lat += input.steer * fwd * 0.5 * dt;

  // Recompose velocity and integrate.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  car.vx = nfx * fwd - nfy * lat;
  car.vy = nfy * fwd + nfx * lat;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  car.slipAngle = Math.atan2(lat, Math.max(1, Math.abs(fwd)));
  car.drifting = drifting || Math.abs(car.slipAngle) > 0.2;
  car.braking = input.brake > 0.25;
  car.handbrake = !!input.handbrake;
  car.throttle = input.throttle;
  return car;
}

/** Slipstream: a rival directly ahead inside a narrow cone cuts drag. */
export function applySlipstreamDraft(car, rivals, dt) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  let best = null;
  let bestD = 240;
  for (const other of rivals) {
    if (other === car || other.finished) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const d = Math.hypot(dx, dy);
    if (d > 30 && d < bestD) {
      const along = (dx * fx + dy * fy) / d;
      const across = Math.abs(-dx * fy + dy * fx) / d;
      if (along > 0.86 && across < 0.32) { best = other; bestD = d; }
    }
  }
  car.slipstream = best !== null;
  car.draftTarget = best || null;
  car.draft = car.slipstream ? Math.max(0, 1 - bestD / 240) : 0;
  return car.slipstream;
}

/** Walls push the car back and spark; cars push each other apart. */
export function resolveTrackAndCarCollisions(cars, track) {
  const half = track.width / 2;
  for (const car of cars) {
    const near = nearestOnTrack(track, car.x, car.y);
    const over = Math.abs(near.side) - (half + 130);
    if (over > 0) {
      const nx = -Math.sin(near.angle);
      const ny = Math.cos(near.angle);
      const push = Math.sign(near.side) || 1;
      car.x -= nx * push * over;
      car.y -= ny * push * over;
      car.vx *= 0.55;
      car.vy *= 0.55;
      car.speed *= 0.55;
      car.scraping = true;
    } else {
      car.scraping = false;
    }
    car.s = near.s;
  }
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = 52;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
        const av = a.vx * ux + a.vy * uy;
        const bv = b.vx * ux + b.vy * uy;
        const swap = (av - bv) * 0.4;
        a.vx -= ux * swap; a.vy -= uy * swap;
        b.vx += ux * swap; b.vy += uy * swap;
      }
    }
  }
}
