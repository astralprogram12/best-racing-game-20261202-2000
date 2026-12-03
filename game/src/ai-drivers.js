// Cinderline GP — ai-drivers.js
// Multi-car racing AI: each rival follows the spline with its own lateral
// racing-line offset, brakes for curvature with visible brake lights, picks
// an overtaking lane when a car is ahead, and paces itself with gentle
// pack cohesion so the field stays a close 3-5 car battle through Lap 3.

import { sampleTrackSpline, nearestOnTrack } from './tracks.js';
import { kmhToUnits } from './physics.js';

/** Build the five AI rivals for a track and the player's car class. */
export function createAiField(track, playerCarId) {
  const classes = ['vipera', 'kodiak', 'mantis', 'kodiak', 'vipera'];
  const field = [];
  for (let i = 0; i < 5; i++) {
    field.push({
      carId: classes[i],
      // Lateral racing-line offset (inside / outside overtaking lanes).
      lane: [-34, 30, -12, 40, 6][i],
      // Cornering bravery: how close to the safe speed the AI holds.
      bravery: [0.94, 0.9, 0.97, 0.88, 0.92][i],
      // Base pace jitter so rivals are not metronomes.
      pace: [1.0, 0.985, 1.01, 0.97, 0.995][i],
      targetSpeed: 0,
    });
  }
  return field;
}

/**
 * Pack cohesion: scale an AI's target speed by its gap to the player so
 * leaders never vanish and backmarkers stay in the fight (capped at +-5%).
 */
export function computePackCohesionFactor(aiCar, playerCar) {
  if (!playerCar || playerCar.finished) return 1;
  const gap = (aiCar.progress - playerCar.progress) / 100;
  if (gap > 26) return 0.95;
  if (gap > 12) return 0.98;
  if (gap < -26) return 1.05;
  if (gap < -12) return 1.02;
  return 1;
}

/** Safe speed for a curvature at this AI's bravery (world units/s). */
function aiSafeSpeed(curv, bravery, grip) {
  const radius = 1 / Math.max(0.0004, Math.abs(curv));
  return Math.sqrt(grip * 28 * radius) * bravery;
}

/**
 * One AI control decision: { throttle, brake, steer, handbrake }.
 * Steers toward a lookahead point on its racing line, brakes when the
 * corner ahead is faster than the safe speed, and offsets to overtake.
 */
export function computeAiControl(aiCar, allCars, track, raceState) {
  const profile = aiCar.profile || { topSpeed: 250, accel: 90, brake: 200, grip: 1, turn: 2.2 };
  const ai = aiCar.ai || { lane: 0, bravery: 0.92, pace: 1, targetSpeed: 0 };
  const near = nearestOnTrack(track, aiCar.x, aiCar.y);
  const speed = Math.hypot(aiCar.vx, aiCar.vy);
  const look = 90 + speed * 0.55;
  // Target point on the spline, offset onto this AI's racing line.
  const target = sampleTrackSpline(track, near.s + look);
  const nx = -Math.sin(target.angle);
  const ny = Math.cos(target.angle);
  // Overtaking lane: if a car is directly ahead and slower, swing wide.
  let lane = ai.lane;
  for (const other of allCars) {
    if (other === aiCar) continue;
    const dx = other.x - aiCar.x, dy = other.y - aiCar.y;
    const d = Math.hypot(dx, dy);
    if (d < 150 && d > 1) {
      const along = (dx * Math.cos(aiCar.angle) + dy * Math.sin(aiCar.angle)) / d;
      if (along > 0.7 && Math.hypot(other.vx, other.vy) < speed) {
        lane = ai.lane > 0 ? -44 : 44;
      }
    }
  }
  const tx = target.x + nx * lane;
  const ty = target.y + ny * lane;
  const want = Math.atan2(ty - aiCar.y, tx - aiCar.x);
  let steerAngle = want - aiCar.angle;
  while (steerAngle > Math.PI) steerAngle -= 2 * Math.PI;
  while (steerAngle < -Math.PI) steerAngle += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, steerAngle * 2.2));
  // Corner speed target: the sharpest curvature in the lookahead.
  let worstCurv = 0;
  for (let d = 40; d <= look + 120; d += 40) {
    const p = sampleTrackSpline(track, near.s + d);
    if (Math.abs(p.curv) > Math.abs(worstCurv)) worstCurv = p.curv;
  }
  const vSafe = aiSafeSpeed(worstCurv, ai.bravery, profile.grip);
  const topUnits = kmhToUnits(profile.topSpeed);
  const cohesion = computePackCohesionFactor(aiCar, raceState ? raceState.playerCar : null);
  const targetSpeed = Math.min(topUnits, vSafe) * ai.pace * cohesion;
  ai.targetSpeed = targetSpeed;
  const braking = speed > targetSpeed * 1.04;
  return {
    throttle: braking ? 0 : 1,
    brake: braking ? 1 : 0,
    steer,
    handbrake: false,
  };
}
