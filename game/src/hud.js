// Cinderline GP — hud.js
// DOM HUD binding: lap counter, position, speed readout, RPM bar, start
// gantry lights, garage car/track picker and the checkered-flag results
// table. The corner pills stay off the road; the canvas minimap carries
// the track shape. All text updates go through here so the screenshots
// and the live game show the same numbers.

import { formatLapTime } from './race-state.js';
import { unitsToKmh } from './physics.js';

/** Sync every HUD pill from the live race state (called once a frame). */
export function syncRaceHud(state) {
  const race = state.raceState;
  const player = race.playerCar;
  const track = race.track;
  const lapEl = document.getElementById('hud-lap');
  if (lapEl) lapEl.textContent = `LAP ${Math.min(player.lap, track.laps)}/${track.laps}`;
  const posEl = document.getElementById('hud-position');
  if (posEl) posEl.textContent = `P${player.position}/6`;
  const timeEl = document.getElementById('hud-time');
  if (timeEl) timeEl.textContent = formatLapTime(race.raceTime);
  const deltaEl = document.getElementById('hud-delta');
  if (deltaEl) {
    const delta = player.lastLap > 0 && player.bestLap > 0 ? player.lastLap - player.bestLap : 0;
    deltaEl.textContent = delta > 0.05 ? `+${delta.toFixed(2)}s` : delta < -0.05 ? `${delta.toFixed(2)}s` : 'BEST';
    deltaEl.style.color = delta < -0.05 ? '#3ddc74' : delta > 0.05 ? '#ffb800' : '#eef1f5';
  }
  const speedEl = document.getElementById('hud-speed');
  if (speedEl) speedEl.textContent = String(Math.round(unitsToKmh(Math.hypot(player.vx, player.vy))));
  const rpmEl = document.getElementById('hud-rpm-fill');
  if (rpmEl) {
    const top = (player.profile ? player.profile.topSpeed : 250) / 1.8;
    const frac = Math.min(1, Math.hypot(player.vx, player.vy) / top);
    rpmEl.style.width = `${Math.round(frac * 100)}%`;
    rpmEl.style.background = frac > 0.88 ? '#ff2d1e' : frac > 0.7 ? '#ffb800' : '#3ddc74';
  }
  const gearEl = document.getElementById('hud-gear');
  if (gearEl) {
    const top = (player.profile ? player.profile.topSpeed : 250) / 1.8;
    const frac = Math.min(1, Math.hypot(player.vx, player.vy) / top);
    gearEl.textContent = `GEAR ${1 + Math.min(5, Math.floor(frac * 6))}`;
  }
  const tagEl = document.getElementById('hud-track-car');
  if (tagEl) tagEl.textContent = `${track.name.toUpperCase()} · ${player.name.toUpperCase()}`;
  const badgeEl = document.getElementById('hud-badge');
  if (badgeEl) {
    if (player.slipstream) { badgeEl.textContent = 'SLIPSTREAM'; badgeEl.style.display = 'block'; }
    else if (player.apexSurge > 0.3) { badgeEl.textContent = 'APEX SURGE'; badgeEl.style.display = 'block'; }
    else badgeEl.style.display = 'none';
  }
  const hintEl = document.getElementById('hud-hint');
  if (hintEl) hintEl.style.opacity = race.raceTime > 6 ? '0.25' : '0.9';
}

/** Render the five standing-start light pods (lit count 0-5, or GO). */
export function renderStartLightsHud(countdown) {
  const wrap = document.getElementById('start-lights');
  if (!wrap) return;
  const pods = wrap.querySelectorAll('.light-pod');
  pods.forEach((pod, i) => {
    pod.classList.toggle('lit', i < countdown.lights);
    pod.classList.toggle('go', countdown.go === true);
  });
  wrap.style.display = countdown.phase === 'countdown' || countdown.go ? 'flex' : 'none';
  const goEl = document.getElementById('start-go');
  if (goEl) goEl.style.display = countdown.go ? 'block' : 'none';
}

/** Show the RACE COMPLETE classification card over the finish line. */
export function showFinishClassification(results, onAction) {
  const overlay = document.getElementById('finish-overlay');
  if (!overlay) return;
  const title = document.getElementById('finish-title');
  const player = results.find((r) => r.isPlayer);
  if (title) title.textContent = player ? `RACE COMPLETE — ${player.position === 1 ? '1ST PLACE' : `${player.position}${['TH', 'ST', 'ND', 'RD'][player.position] || 'TH'} PLACE`}` : 'RACE COMPLETE';
  const table = document.getElementById('finish-table');
  if (table) {
    table.innerHTML = results.map((r) => {
      const time = r.finished ? formatLapTime(r.totalTime) : 'DNF';
      const best = formatLapTime(r.bestLap);
      return `<div class="finish-row${r.isPlayer ? ' you' : ''}"><span class="finish-pos">P${r.position}</span><span class="finish-name">${r.name}${r.carClass ? ` · ${r.carClass}` : ''}${r.isPlayer ? ' (YOU)' : ''}</span><span class="finish-time">${time}</span><span class="finish-best">BEST ${best}</span></div>`;
    }).join('');
  }
  overlay.style.display = 'flex';
  const wire = (id, action) => {
    const el = document.getElementById(id);
    if (el) el.onclick = () => onAction(action);
  };
  wire('btn-next-track', 'next-track');
  wire('btn-change-car', 'change-car');
  wire('btn-race-again', 'race-again');
}

/** Hide the finish overlay (for a restart). */
export function hideFinishOverlay() {
  const overlay = document.getElementById('finish-overlay');
  if (overlay) overlay.style.display = 'none';
}

/** Wire the garage track/car picker; calls onSelect({ trackId, carId }). */
export function bindGaragePicker(onSelect) {
  const modal = document.getElementById('garage-modal');
  if (!modal) return;
  modal.style.display = 'flex';
  const startBtn = document.getElementById('garage-start');
  const read = () => {
    const trackId = (document.querySelector('input[name="track"]:checked') || {}).value || 'saffron';
    const carId = (document.querySelector('input[name="car"]:checked') || {}).value || 'vipera';
    return { trackId, carId };
  };
  if (startBtn) startBtn.onclick = () => { modal.style.display = 'none'; onSelect(read()); };
  modal.querySelectorAll('input[name="track"], input[name="car"]').forEach((el) => {
    el.addEventListener('change', () => {
      const label = document.getElementById('garage-choice');
      const { trackId, carId } = read();
      if (label) label.textContent = `${trackId.toUpperCase()} · ${carId.toUpperCase()}`;
    });
  });
}

/** Show the garage again (from pause or the finish screen). */
export function showGarage() {
  const modal = document.getElementById('garage-modal');
  if (modal) modal.style.display = 'flex';
}

/** Announce a one-line status for screen readers. */
export function announceStatus(text) {
  const el = document.getElementById('status');
  if (el) el.textContent = text;
}
