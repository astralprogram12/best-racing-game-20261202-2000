// Cinderline GP — race-state.js
// Race state: standing-start light sequence, anti-cut sector checkpoints,
// lap counting, live position sorting and the finish classification.
// Progress is lap * track length + spline distance, so positions sort by
// how far around the circuit a car really is.

import { sampleTrackSpline } from './tracks.js';

/** Fresh race state for a track and its six cars. */
export function createRaceState(track, cars) {
  const playerCar = cars.find((c) => c.isPlayer) || cars[0];
  return {
    track,
    cars,
    playerCar,
    phase: 'garage', // garage | countdown | race | finish
    raceTime: 0,
    lights: 0, // 0-5 lit during the standing start
    lightsTime: 0,
    goTime: 0,
    countdown: 0,
    results: null,
  };
}

/** Place every car on its grid slot, facing down the start straight. */
export function placeCarsOnGrid(track, cars) {
  for (const car of cars) {
    const slot = track.grid[car.gridSlot] || track.grid[0];
    car.x = slot.x;
    car.y = slot.y;
    car.angle = slot.angle;
    car.vx = 0; car.vy = 0;
    car.speed = 0;
    car.s = slot.s;
    car.lap = 1;
    // Accumulated forward distance (positions sort by this, so crossing the
    // start line never drops a car behind one still behind the line).
    car.distance = 0;
    car.prevS = slot.s;
    car.progress = 0;
    car.nextCheckpoint = 1;
    car.lapStart = 0;
    car.lastLap = 0;
    car.bestLap = 0;
    car.totalTime = 0;
    car.finished = false;
    car.finishTime = 0;
    car.position = car.gridSlot + 1;
  }
}

/** Standing start: five lights, one a second, then GO. Returns true on GO. */
export function stepStartLights(raceState, dt) {
  raceState.lightsTime += dt;
  const lit = Math.min(5, Math.floor(raceState.lightsTime / 0.7) + 1);
  raceState.lights = lit;
  if (raceState.lightsTime >= 3.5) {
    raceState.phase = 'race';
    raceState.goTime = raceState.raceTime;
    raceState.lights = 0;
    return true;
  }
  return false;
}

/**
 * Advance laps and positions. A lap counts only after the car passed all
 * sector checkpoints (anti-cut); positions sort by total progress.
 */
export function updateLapAndStandings(raceState, cars, track) {
  const totalLaps = track.laps;
  for (const car of cars) {
    if (car.finished) continue;
    // Arc-length before this step (for the checkpoint crossing test).
    const prevS = car.prevS;
    // Accumulate forward arc-length travel for positions (wrap-aware).
    let ds = car.s - car.prevS;
    if (ds > track.length / 2) ds -= track.length;
    if (ds < -track.length / 2) ds += track.length;
    if (ds > 0) car.distance += ds;
    car.prevS = car.s;
    car.progress = car.distance;
    // Sector checkpoints: advance in order as the car passes each one.
    const cp = track.checkpoints[car.nextCheckpoint % track.checkpoints.length];
    const prev = prevS;
    let crossed = false;
    if (car.nextCheckpoint < track.checkpoints.length) {
      crossed = prev < cp && car.s >= cp;
    } else {
      crossed = prev > car.s; // wrapped past the start line
    }
    if (crossed) {
      car.nextCheckpoint += 1;
      if (car.nextCheckpoint > track.checkpoints.length) {
        car.nextCheckpoint = 1;
        car.lap += 1;
        const lapTime = raceState.raceTime - car.lapStart;
        car.lastLap = lapTime;
        if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
        car.lapStart = raceState.raceTime;
        if (car.lap > totalLaps) {
          car.finished = true;
          car.finishTime = raceState.raceTime;
          car.totalTime = raceState.raceTime;
        }
      }
    }
  }
  // Live positions by progress (finished cars first, by finish time).
  const ranked = [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  ranked.forEach((car, i) => { car.position = i + 1; });
  return ranked;
}

/** The finish classification: every car, position, class, times, best lap. */
export function buildFinishClassification(raceState, cars) {
  const ranked = [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  return ranked.map((car, i) => ({
    position: i + 1,
    name: car.driver || car.name,
    carClass: car.name,
    isPlayer: car.isPlayer,
    totalTime: car.finished ? car.finishTime : car.totalTime,
    bestLap: car.bestLap,
    finished: car.finished,
  }));
}

/** Format a seconds time as MM:SS.cc for the HUD and results. */
export function formatLapTime(seconds) {
  if (!seconds || seconds <= 0 || !Number.isFinite(seconds)) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

/** Gap from the leader in seconds, for the position display. */
export function gapToLeader(raceState, car) {
  const leader = raceState.cars.reduce((best, c) => (c.progress > best.progress ? c : best), raceState.cars[0]);
  if (car === leader) return 0;
  const leadSpeed = Math.max(20, Math.hypot(leader.vx, leader.vy));
  return (leader.progress - car.progress) / leadSpeed;
}
