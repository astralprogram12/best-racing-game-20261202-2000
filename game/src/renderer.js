// Cinderline GP — renderer.js
// Layered 2.5D Canvas renderer: terrain and a stroked track ribbon, red/white
// apex curbs, braking boards, a checkered finish band under an overhead
// gantry, extruded car silhouettes, a persistent skid buffer, smoke and
// sparks, speed streaks and a corner minimap. The camera follows the player
// with velocity lookahead so you see the corner ahead, not road behind.

import { sampleTrackSpline } from './tracks.js';
import { slotColor } from './cars.js';
import { unitsToKmh } from './physics.js';

const VIEW_W = 1280;
const VIEW_H = 800;

/** Darken a hex colour by a factor (for 2.5D side faces). */
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * f)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * f)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

// --- 2.5D vertical-depth helpers -----------------------------------------
// One unified light direction (sun from the top-left): every cast shadow
// falls down-right, so the whole frame reads under one sun. Camera-relative
// extrusion projects a structure's top slightly AWAY from the camera
// centre, so vertical objects lean outward like a real elevated view.
// Everything here is pure math on fixed inputs: no randomness, no clock,
// so the same frame renders byte-identical every time.
const LIGHT = { x: 0.55, y: 0.83 }; // unit-ish light direction (down-right)
const EXTRUDE_F = 0.00016; // top-offset factor per unit of height

/** Deterministic 0..1 hash from an integer seed. */
function hash01(n) {
  let t = (n * 2654435761) >>> 0;
  t ^= t >>> 13; t = Math.imul(t, 0x5bd1e995); t ^= t >>> 15;
  return (t >>> 0) / 4294967296;
}

/** Camera-relative top offset for a structure of height h at (x, y). */
function topOffset(cam, x, y, h) {
  const dx = x - cam.x, dy = y - cam.y;
  const d = Math.hypot(dx, dy) || 1;
  // Distance term (true perspective lean) plus a fixed lean per unit of
  // height, so tall structures still read when close to the camera centre.
  const k = h * EXTRUDE_F + (h * 0.06) / d;
  return { ox: dx * k, oy: dy * k };
}

/** Cast-shadow offset for a structure of height h (light direction). */
function shadowOffset(h) {
  return { sx: LIGHT.x * h * 0.5, sy: LIGHT.y * h * 0.5 };
}

/** Stroke a polygon path through pts [[x,y],...] (closed). */
function polyPath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

/** Fill a polygon shifted by (ox, oy). */
function fillShiftedPoly(ctx, pts, ox, oy) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0] + ox, pts[0][1] + oy);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] + ox, pts[i][1] + oy);
  ctx.closePath();
  ctx.fill();
}

/** Build the renderer for a canvas: precompute the track path and curbs. */
export function createRaceRenderer(canvas, track) {
  const ctx = canvas.getContext('2d');
  const path = new Path2D();
  const samples = track.samples;
  path.moveTo(samples[0].x, samples[0].y);
  for (let i = 1; i < samples.length; i++) path.lineTo(samples[i].x, samples[i].y);
  path.closePath();
  // Curb dashes on the outside of sharp corners, alternating red/white.
  const curbs = [];
  let dash = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (Math.abs(s.curv) < 0.0013) continue;
    const side = Math.sign(s.curv);
    const nx = -Math.sin(s.angle) * side;
    const ny = Math.cos(s.angle) * side;
    const off = track.width / 2 + 8;
    curbs.push({ x: s.x + nx * off, y: s.y + ny * off, angle: s.angle, color: dash % 2 === 0 ? track.palette.curbA : track.palette.curbB });
    dash++;
  }
  return {
    canvas, ctx, track, path, curbs,
    camera: { x: track.start.x, y: track.start.y, scale: 1.40 },
    skids: [],
    smoke: [],
    sparks: [],
    streaks: [],
  };
}

/** Add a skid-mark segment (world coords) to the persistent buffer. */
export function addSkidMark(renderer, x1, y1, x2, y2) {
  renderer.skids.push({ x1, y1, x2, y2, a: 0.72 });
  if (renderer.skids.length > 2200) renderer.skids.splice(0, 400);
}

/** Add a smoke puff at a world position. */
export function addSmokePuff(renderer, x, y, r) {
  renderer.smoke.push({ x, y, r, a: 0.62, life: 1.1 });
  if (renderer.smoke.length > 320) renderer.smoke.shift();
}

/**
 * A layered drift/dust plume: overlapping puffs fanning out behind a point
 * (angle = the car's heading; puffs trail behind it). Used by the staged
 * shots so the smoke reads as one thick plume, not scattered dots.
 */
export function addSmokePlume(renderer, x, y, angle, count, spread) {
  for (let i = 0; i < count; i++) {
    const back = 18 + i * 16;
    const side = (i % 2 === 0 ? 1 : -1) * (6 + (i % 3) * spread);
    const px = x - Math.cos(angle) * back + (-Math.sin(angle)) * side;
    const py = y - Math.sin(angle) * back + Math.cos(angle) * side;
    addSmokePuff(renderer, px, py, 11 + (i % 4) * 4);
  }
}

/** Add a spark streak at a world position, flying in a direction. */
export function addSparkBurst(renderer, x, y, angle) {
  for (let i = 0; i < 5; i++) {
    const a = angle + (Math.random() - 0.5) * 1.6;
    renderer.sparks.push({ x, y, vx: Math.cos(a) * 320, vy: Math.sin(a) * 320, life: 0.35 });
  }
  if (renderer.sparks.length > 300) renderer.sparks.splice(0, 60);
}

/** Fade and age particles and skid marks. */
function updateEffects(renderer, dt) {
  for (const s of renderer.smoke) { s.life -= dt; s.r += 26 * dt; s.a = Math.max(0, s.life * 0.55); }
  renderer.smoke = renderer.smoke.filter((s) => s.life > 0);
  for (const s of renderer.sparks) { s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; }
  renderer.sparks = renderer.sparks.filter((s) => s.life > 0);
  for (const s of renderer.skids) s.a = Math.max(0.4, s.a - dt * 0.003);
}

/** The checkered start/finish band across the track at s = 0. */
export function drawTrackAndFinishGantry(ctx, track, state, cam) {
  const p = sampleTrackSpline(track, 0);
  const half = track.width / 2;
  if (!state || state.band !== false) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    const sq = 12;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < Math.floor(track.width / sq); col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#0c0e12' : '#ffffff';
        ctx.fillRect(-18 + row * sq, -half + col * sq, sq, sq);
      }
    }
    ctx.restore();
  }
  // Overhead gantry — a tall 2.5D bridge: side trusses, an extruded top
  // beam with cross-bracing and a FINISH header, and a bold diagonal
  // shadow cast across the starting grid. Drawn after the cars so it
  // reads as a bridge above them. The shadow depth comes from the track
  // palette (Saltflat gets a deeper one for contrast).
  if (state && state.gantry) {
    const shadowA = track.palette.gantryShadow ?? 0.35;
    const rot = (lx, ly) => {
      const c = Math.cos(p.angle), s = Math.sin(p.angle);
      return [p.x + lx * c - ly * s, p.y + lx * s + ly * c];
    };
    // Bold diagonal shadow: the beam footprint sheared along the track
    // and thrown down-right by the low sun, across the whole grid.
    const shPts = [[-34, -half - 20], [26, -half - 20], [34, half + 20], [-26, half + 20]].map(([lx, ly]) => {
      const w = rot(lx + ly * 0.45, ly);
      return [w[0] + LIGHT.x * 150, w[1] + LIGHT.y * 150];
    });
    ctx.fillStyle = `rgba(0,0,0,${shadowA})`;
    polyPath(ctx, shPts);
    ctx.fill();
    // Base beam + truss feet (in the gantry's own rotated frame).
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = '#10131a';
    ctx.fillRect(-16, -half - 26, 32, track.width + 52);
    ctx.fillRect(-14, -half - 26, 28, 14);
    ctx.fillRect(-14, half + 12, 28, 14);
    ctx.restore();
    // Extruded top beam (world space, offset away from the camera).
    const top = cam ? topOffset(cam, p.x, p.y, 150) : { ox: 0, oy: 0 };
    const bA = rot(-16, -half - 26), bB = rot(16, -half - 26);
    const bC = rot(16, half + 26), bD = rot(-16, half + 26);
    const tA = [bA[0] + top.ox, bA[1] + top.oy], tB = [bB[0] + top.ox, bB[1] + top.oy];
    const tC = [bC[0] + top.ox, bC[1] + top.oy], tD = [bD[0] + top.ox, bD[1] + top.oy];
    // Side walls (the two long faces of the beam).
    ctx.fillStyle = shade('#10131a', 0.55);
    polyPath(ctx, [bA, bB, tB, tA]);
    ctx.fill();
    ctx.fillStyle = shade('#10131a', 0.75);
    polyPath(ctx, [bD, bC, tC, tD]);
    ctx.fill();
    // Top face: pale beam with subtle truss cross-bracing.
    ctx.fillStyle = '#f5f1e6';
    polyPath(ctx, [tA, tB, tC, tD]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(16,19,26,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const steps = 3;
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const ax = tA[0] + (tD[0] - tA[0]) * t0, ay = tA[1] + (tD[1] - tA[1]) * t0;
      const bx = tB[0] + (tC[0] - tB[0]) * t1, by = tB[1] + (tC[1] - tB[1]) * t1;
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
    }
    ctx.stroke();
    ctx.strokeStyle = '#10131a';
    ctx.lineWidth = 3;
    polyPath(ctx, [tA, tB, tC, tD]);
    ctx.stroke();
    // Truss towers at the two sides: posts from the feet to the top beam.
    ctx.strokeStyle = '#10131a';
    ctx.lineWidth = 8;
    for (const ly of [-half - 19, half + 19]) {
      const base = rot(0, ly);
      ctx.beginPath();
      ctx.moveTo(base[0], base[1]);
      ctx.lineTo(base[0] + top.ox, base[1] + top.oy);
      ctx.stroke();
    }
    // FINISH header: a dark sign plate centred on the top beam, pale
    // text on top, so it reads at any angle and overhangs cleanly.
    ctx.save();
    ctx.translate(p.x + top.ox, p.y + top.oy);
    ctx.rotate(p.angle);
    ctx.fillStyle = '#10131a';
    ctx.fillRect(-32, -10, 64, 20);
    ctx.fillStyle = '#f5f1e6';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FINISH', 0, 0);
    ctx.restore();
  }
}

/** One car's 2.5D silhouette: shadow, extruded side, livery top face. */
export function drawCarSilhouette25D(ctx, car, track, cam) {
  const spec = car.profile || {};
  const body = spec.body || '#ff3b30';
  const accent = spec.accent || '#f5f1e6';
  const trim = spec.trim || '#1d212b';
  const L = car.length, W = car.width;
  const hl = L / 2, hw = W / 2;
  // Camera-relative roof offset: the greenhouse sits a few px away from
  // the chassis footprint, in the direction away from the camera, so the
  // car reads as a solid with height instead of a flat decal.
  let roofLx = 0, roofLy = 0;
  if (cam) {
    const dx = car.x - cam.x, dy = car.y - cam.y;
    const d = Math.hypot(dx, dy) || 1;
    const wx = (dx / d) * 9, wy = (dy / d) * 9;
    const ca = Math.cos(-car.angle), sa = Math.sin(-car.angle);
    roofLx = wx * ca - wy * sa;
    roofLy = wx * sa + wy * ca;
  }
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Drop shadow: a soft offset ellipse plus a tight dark contact patch
  // under the wheels so the car sits ON the tarmac, not above it.
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(6, 9, hl + 4, hw + 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath();
  ctx.ellipse(0, 2, hl - 2, hw - 1, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wet-asphalt reflection (Harbor): a soft body-coloured sheen under
  // the car, stretched along the heading, so the car sits in a puddle
  // of its own colour on the damp dusk tarmac instead of floating on
  // a flat dark slab. Additive, low alpha, drawn under the body.
  if (track.id === 'harbor') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.13;
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(6, 8, hl + 22, hw + 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Extruded side: the body shifted up-left, darker, to fake height.
  const lift = 7;
  ctx.fillStyle = shade(body, 0.45);
  ctx.beginPath();
  ctx.moveTo(-hl, -hw);
  ctx.lineTo(hl, -hw);
  ctx.lineTo(hl, hw);
  ctx.lineTo(-hl, hw);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(body, 0.55);
  ctx.fillRect(-hl, -hw - lift, L, lift);
  // Top face.
  ctx.fillStyle = body;
  ctx.beginPath();
  if (spec.silhouette === 'openwheel') {
    // Narrow tapered nose, wide rear.
    ctx.moveTo(hl + 10, 0);
    ctx.lineTo(hl - 18, -hw * 0.55);
    ctx.lineTo(-hl + 8, -hw * 0.8);
    ctx.lineTo(-hl, -hw * 0.8);
    ctx.lineTo(-hl, hw * 0.8);
    ctx.lineTo(-hl + 8, hw * 0.8);
    ctx.lineTo(hl - 18, hw * 0.55);
    ctx.closePath();
  } else if (spec.silhouette === 'wedge') {
    ctx.moveTo(hl, -hw * 0.7);
    ctx.lineTo(hl - 8, -hw);
    ctx.lineTo(-hl + 6, -hw);
    ctx.lineTo(-hl, -hw * 0.75);
    ctx.lineTo(-hl, hw * 0.75);
    ctx.lineTo(-hl + 6, hw);
    ctx.lineTo(hl - 8, hw);
    ctx.lineTo(hl, hw * 0.7);
    ctx.closePath();
  } else {
    // Prototype: teardrop.
    ctx.moveTo(hl + 6, 0);
    ctx.quadraticCurveTo(hl - 10, -hw, 0, -hw * 0.95);
    ctx.quadraticCurveTo(-hl, -hw * 0.8, -hl, 0);
    ctx.quadraticCurveTo(-hl, hw * 0.8, 0, hw * 0.95);
    ctx.quadraticCurveTo(hl - 10, hw, hl + 6, 0);
    ctx.closePath();
  }
  ctx.fill();
  // Diagonal specular paint highlight, clipped to the body outline.
  // A hard bright band (not a soft wash) so the roof pops against the
  // dark canopy glass even at 256x160.
  ctx.save();
  ctx.clip();
  const hgrad = ctx.createLinearGradient(-hl, -hw, hl, hw);
  hgrad.addColorStop(0, 'rgba(255,255,255,0)');
  hgrad.addColorStop(0.42, 'rgba(255,255,255,0.42)');
  hgrad.addColorStop(0.55, 'rgba(255,255,255,0.18)');
  hgrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hgrad;
  ctx.beginPath();
  ctx.moveTo(-hl + 6, -hw);
  ctx.lineTo(hl - 6, -hw);
  ctx.lineTo(hl - 26, hw);
  ctx.lineTo(-hl - 14, hw);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Exposed rubber: four dark slicks protruding just past the bodywork
  // at the corners, so the car reads as a machine on tyres, not a
  // capsule. A crisp front splitter and a rear wing base (dark blades
  // with drop shadows) frame the nose and tail; all of it survives
  // 256x160 downscaling because it is high-contrast geometry, not
  // shading. The livery section below draws its accent wing/spoiler
  // on top of the wing base.
  const tyreL = 18, tyreW = 9;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(sx * (hl - 16) - tyreL / 2 + 2, sy * (hw + 1) - tyreW / 2 + 3, tyreL, tyreW);
      ctx.fillStyle = '#0b0d10';
      ctx.fillRect(sx * (hl - 16) - tyreL / 2, sy * (hw + 1) - tyreW / 2, tyreL, tyreW);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(sx * (hl - 16) - tyreL / 2, sy * (hw + 1) - tyreW / 2, tyreL, 2);
    }
  }
  // Front splitter: a dark blade ahead of the nose, with a drop shadow
  // and a bright leading edge.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(hl + 2, -hw * 0.85 + 2, 8, hw * 1.7);
  ctx.fillStyle = '#14171e';
  ctx.fillRect(hl + 2, -hw * 0.85, 8, hw * 1.7);
  ctx.fillStyle = accent;
  ctx.fillRect(hl + 8, -hw * 0.85, 2, hw * 1.7);
  // Rear wing base: a wide dark blade across the tail, with a drop
  // shadow; the accent wing in the livery section sits on top of it.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(-hl - 13, -hw * 1.05 + 2, 10, hw * 2.1);
  ctx.fillStyle = '#14171e';
  ctx.fillRect(-hl - 13, -hw * 1.05, 10, hw * 2.1);
  // Livery: centre stripe / canopy / wing by silhouette.
  ctx.fillStyle = accent;
  if (spec.silhouette === 'openwheel') {
    ctx.fillRect(-hl - 2, -hw * 0.95, 12, hw * 1.9); // rear wing
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.arc(hl - 26, -hw * 0.62, 9, 0, Math.PI * 2);
    ctx.arc(hl - 26, hw * 0.62, 9, 0, Math.PI * 2);
    ctx.fill(); // exposed rear slicks
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.ellipse(4, 0, 16, 9, 0, 0, Math.PI * 2);
    ctx.fill(); // cockpit
  } else if (spec.silhouette === 'wedge') {
    ctx.fillRect(-hl + 4, -6, L - 10, 5);
    ctx.fillRect(-hl + 4, 1, L - 10, 5); // dual racing stripes
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.ellipse(6, 0, 15, 10, 0, 0, Math.PI * 2);
    ctx.fill(); // canopy
    ctx.fillStyle = accent;
    ctx.fillRect(-hl - 4, -hw, 10, hw * 2); // ducktail spoiler
  } else {
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.ellipse(8, 0, 17, 9, 0, 0, Math.PI * 2);
    ctx.fill(); // canopy
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(-hl + 2, -hw * 0.9);
    ctx.lineTo(-hl - 10, -hw * 1.25);
    ctx.lineTo(-hl - 10, -hw * 0.4);
    ctx.closePath();
    ctx.moveTo(-hl + 2, hw * 0.9);
    ctx.lineTo(-hl - 10, hw * 1.25);
    ctx.lineTo(-hl - 10, hw * 0.4);
    ctx.closePath();
    ctx.fill(); // swept delta wing
  }
  // Bold centre stripe on the rear deck (open-wheel and prototype; the
  // wedge already has dual stripes) and a number roundel on the nose,
  // so each car carries high-contrast identity marks that read at
  // thumbnail scale. The stripe stops short of the canopy so it never
  // crosses the windshield.
  if (spec.silhouette !== 'wedge') {
    ctx.fillStyle = accent;
    ctx.fillRect(-hl + 12, -4, hl - 26, 8);
  }
  ctx.fillStyle = '#f5f1e6';
  ctx.beginPath();
  ctx.arc(hl - 10, 0, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#10131a';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#10131a';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String((car.gridSlot || 0) + 1), hl - 10, 1);
  // Greenhouse: dark tinted windshield, offset away from the camera so
  // the roof reads as a separate raised plane, with a specular glint.
  // The glass is near-black so the bright roof highlight next to it
  // gives maximum contrast at thumbnail scale.
  ctx.fillStyle = '#080d14';
  ctx.beginPath();
  ctx.ellipse(6 + roofLx, roofLy, 15, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(6 + roofLx - 7, roofLy + 3);
  ctx.lineTo(6 + roofLx + 7, roofLy - 4);
  ctx.stroke();
  // Apex Exit Surge: a speed-trail ribbon behind the car plus a layered
  // exhaust flame — amber outer flame, orange mid, cyan-white core — so
  // the surge is unmistakable in a frozen frame. The trail and flame
  // are deliberately oversized: at 256x160 the surge must read as a
  // bright comet tail, not a faint wisp.
  if (car.apexSurge > 0.3) {
    const s = car.apexSurge;
    const trail = 110 + 60 * s;
    const grad = ctx.createLinearGradient(-hl, 0, -hl - trail, 0);
    grad.addColorStop(0, `rgba(255,170,40,${0.6 * s})`);
    grad.addColorStop(0.6, `rgba(255,120,30,${0.34 * s})`);
    grad.addColorStop(1, 'rgba(255,120,30,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-hl + 4, -11);
    ctx.lineTo(-hl - trail, -3);
    ctx.lineTo(-hl - trail, 3);
    ctx.lineTo(-hl + 4, 11);
    ctx.closePath();
    ctx.fill();
    // Outer amber flame.
    ctx.fillStyle = `rgba(255,150,30,${0.85 * s})`;
    ctx.beginPath();
    ctx.moveTo(-hl - 2, -9);
    ctx.lineTo(-hl - 36 - 20 * s, 0);
    ctx.lineTo(-hl - 2, 9);
    ctx.closePath();
    ctx.fill();
    // Orange mid flame.
    ctx.fillStyle = `rgba(255,90,20,${0.9 * s})`;
    ctx.beginPath();
    ctx.moveTo(-hl - 2, -6);
    ctx.lineTo(-hl - 26 - 14 * s, 0);
    ctx.lineTo(-hl - 2, 6);
    ctx.closePath();
    ctx.fill();
    // Cyan-white core.
    ctx.fillStyle = `rgba(190,240,255,${0.95 * s})`;
    ctx.beginPath();
    ctx.moveTo(-hl - 2, -3.5);
    ctx.lineTo(-hl - 16 - 10 * s, 0);
    ctx.lineTo(-hl - 2, 3.5);
    ctx.closePath();
    ctx.fill();
  }
  // Brake lights: red halo plus bright dots so they glow at dusk, and
  // a glowing red streak trailing behind the rear so braking reads as
  // motion into the corner, not just two dots.
  if (car.braking) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const streak = ctx.createLinearGradient(-hl, 0, -hl - 85, 0);
    streak.addColorStop(0, 'rgba(255,45,30,0.55)');
    streak.addColorStop(1, 'rgba(255,45,30,0)');
    ctx.fillStyle = streak;
    ctx.beginPath();
    ctx.moveTo(-hl + 4, -hw * 0.55 - 4);
    ctx.lineTo(-hl - 85, -hw * 0.28);
    ctx.lineTo(-hl - 85, hw * 0.28);
    ctx.lineTo(-hl + 4, hw * 0.55 + 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,45,30,0.35)';
    ctx.beginPath();
    ctx.arc(-hl + 2, -hw * 0.55, 10, 0, Math.PI * 2);
    ctx.arc(-hl + 2, hw * 0.55, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff2d1e';
    ctx.beginPath();
    ctx.arc(-hl + 2, -hw * 0.55, 5, 0, Math.PI * 2);
    ctx.arc(-hl + 2, hw * 0.55, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Headlight cones (world space, drawn after the body): twin warm
  // additive beams ahead of every car at dusk — one per lamp, fanned
  // slightly apart — brightest and longest on the player car, plus
  // glowing lamp dots at the nose so the light has a visible source.
  // On other tracks only the player car gets beams (a hero-car cue).
  if (track.id === 'harbor' || car.isPlayer) {
    const beamLen = car.isPlayer ? 235 : 165;
    const beamA = car.isPlayer ? 0.5 : 0.32;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    for (const side of [-1, 1]) {
      const y0 = side * 9;
      const grad = ctx.createLinearGradient(car.length / 2, 0, car.length / 2 + beamLen, 0);
      grad.addColorStop(0, `rgba(255,225,140,${beamA})`);
      grad.addColorStop(1, 'rgba(255,225,140,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(car.length / 2, y0 - 5);
      ctx.lineTo(car.length / 2 + beamLen, y0 - 27);
      ctx.lineTo(car.length / 2 + beamLen, y0 + 27);
      ctx.lineTo(car.length / 2, y0 + 5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    ctx.fillStyle = '#fff6d8';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(car.length / 2 + 2, side * 9, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  // Warm rim light at dusk: on Harbor the floodlights catch the car's
  // sun-facing flank with a warm additive edge, so dark liveries pop
  // off the dark asphalt instead of sinking into it.
  if (track.id === 'harbor') {
    const s = Math.sin(car.angle), c = Math.cos(car.angle);
    const dotPlus = 0.55 * s - 0.83 * c; // +y side normal vs sun direction
    const side = dotPlus > 0 ? 1 : -1;
    const fx = car.x + c * hl - s * side * (hw + 2);
    const fy = car.y + s * hl + c * side * (hw + 2);
    const bx = car.x - c * hl - s * side * (hw + 2);
    const by = car.y - s * hl + c * side * (hw + 2);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(255,180,90,0.5)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.restore();
  }
  // Player ring so the driver's own car is unmistakable.
  if (car.isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/** Skid ribbons, smoke and sparks (world space). */
export function drawDriftSkidsAndSparks(ctx, renderer) {
  ctx.save();
  ctx.lineCap = 'round';
  // Dual tyre skidmarks: each segment is drawn twice, offset either side
  // of the centreline, so the pair reads as two dark tyres at any zoom.
  for (const s of renderer.skids) {
    const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
    const len = Math.hypot(dx, dy) || 1;
    const px = (-dy / len) * 6, py = (dx / len) * 6;
    ctx.strokeStyle = `rgba(8,8,10,${s.a})`;
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(s.x1 + px, s.y1 + py);
    ctx.lineTo(s.x2 + px, s.y2 + py);
    ctx.moveTo(s.x1 - px, s.y1 - py);
    ctx.lineTo(s.x2 - px, s.y2 - py);
    ctx.stroke();
  }
  // Layered smoke: warm-gray outer halo, white mid, bright core.
  for (const s of renderer.smoke) {
    ctx.fillStyle = `rgba(200,190,175,${s.a * 0.45})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r * 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(245,245,240,${s.a * 0.75})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${s.a})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const s of renderer.sparks) {
    ctx.strokeStyle = `rgba(255,${140 + Math.floor(80 * s.life)},20,${Math.min(1, s.life * 3)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x - s.vx * 0.06, s.y - s.vy * 0.06);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Slipstream airflow arcs: curved translucent arcs bridging a drafting
 * car and the lead car it is tucked behind, so the draft reads in a
 * frozen frame.
 */
export function drawSlipstreamArcs(ctx, cars) {
  ctx.save();
  for (const car of cars) {
    if (!car.slipstream || !car.draftTarget) continue;
    const lead = car.draftTarget;
    const mx = (car.x + lead.x) / 2, my = (car.y + lead.y) / 2;
    // Bow the arcs sideways (perpendicular to the gap) in both directions.
    const dx = lead.x - car.x, dy = lead.y - car.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = (-dy / len) * 26, py = (dx / len) * 26;
    for (const [off, alpha, width] of [[1, 0.4, 4], [-1, 0.3, 3], [0, 0.22, 6]]) {
      ctx.strokeStyle = `rgba(190,230,255,${alpha})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(car.x, car.y);
      ctx.quadraticCurveTo(mx + px * off, my + py * off, lead.x, lead.y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Corner minimap (screen space): track outline, finish tick, car dots. */
function drawMinimap(ctx, track, cars) {
  const mw = 180, mh = 130, mx = 18, my = 18;
  ctx.save();
  ctx.fillStyle = 'rgba(12,15,22,0.82)';
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(mx - 8, my - 8, mw + 16, mh + 16, 10);
  ctx.fill();
  ctx.stroke();
  const b = track.bounds;
  const sx = mw / (b.maxX - b.minX);
  const sy = mh / (b.maxY - b.minY);
  const sc = Math.min(sx, sy);
  const ox = mx + (mw - (b.maxX - b.minX) * sc) / 2;
  const oy = my + (mh - (b.maxY - b.minY) * sc) / 2;
  const px = (x) => ox + (x - b.minX) * sc;
  const py = (y) => oy + (y - b.minY) * sc;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  track.samples.forEach((s, i) => { if (i === 0) ctx.moveTo(px(s.x), py(s.y)); else ctx.lineTo(px(s.x), py(s.y)); });
  ctx.closePath();
  ctx.stroke();
  // Finish tick.
  const f = track.start;
  ctx.fillStyle = '#e63946';
  ctx.fillRect(px(f.x) - 4, py(f.y) - 4, 8, 8);
  // Cars.
  for (const car of cars) {
    ctx.fillStyle = slotColor(car.gridSlot);
    ctx.beginPath();
    ctx.arc(px(car.x), py(car.y), car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px(car.x), py(car.y), 9, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Faceted rock polygon for a boulder (deterministic, hash-jittered). */
function rockPoly(cx, cy, r, seed) {
  const pts = [];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + hash01(seed + k * 7) * 0.4;
    const rr = r * (0.78 + hash01(seed + k * 13) * 0.3);
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.85]);
  }
  return pts;
}

/**
 * Faceted rock: cast shadow, dark side face (the outline shifted away
 * from the camera), lit top plane, chiseled strata chords and a lit rim.
 */
function drawFacetedRock(ctx, pts, topColor, h, cam) {
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p[0]; cy += p[1]; }
  cx /= pts.length; cy /= pts.length;
  const sh = shadowOffset(h);
  const top = topOffset(cam, cx, cy, h);
  ctx.fillStyle = 'rgba(20,12,6,0.30)';
  fillShiftedPoly(ctx, pts, sh.sx, sh.sy);
  ctx.fillStyle = shade(topColor, 0.42);
  fillShiftedPoly(ctx, pts, top.ox, top.oy);
  ctx.fillStyle = topColor;
  polyPath(ctx, pts);
  ctx.fill();
  // Chiseled strata: deterministic chords clipped to the top plane.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
  }
  ctx.save();
  polyPath(ctx, pts);
  ctx.clip();
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 3;
  const slope = (hash01(pts.length * 7 + 3) - 0.5) * 0.5;
  for (const frac of [0.35, 0.65]) {
    const y0 = minY + (maxY - minY) * frac;
    ctx.beginPath();
    ctx.moveTo(minX, y0);
    ctx.lineTo(maxX, y0 + (maxX - minX) * slope);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  polyPath(ctx, pts);
  ctx.stroke();
  ctx.restore();
}

/**
 * One terrain feature in 2.5D: extruded tops, shaded side faces and
 * unified directional cast shadows. All variation comes from fixed
 * catalog data or hash01 — nothing here reads the clock or Math.random.
 */
function drawFeature(ctx, f, cam, track) {
  if (f.kind === 'glow') {
    // Warm floodlight pool: radial amber gradient fading to clear.
    const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, Math.max(f.rx, f.ry));
    grad.addColorStop(0, `rgba(${f.color},0.4)`);
    grad.addColorStop(1, `rgba(${f.color},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(f.x, f.y, f.rx, f.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (f.kind === 'blob') {
    if (f.shadow) {
      ctx.fillStyle = 'rgba(20,12,6,0.28)';
      ctx.beginPath();
      ctx.ellipse(f.x + 22, f.y + 26, f.rx, f.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.ellipse(f.x, f.y, f.rx, f.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (f.kind === 'mesa') {
    drawFacetedRock(ctx, f.pts, f.top, f.h, cam);
    return;
  }
  if (f.kind === 'boulder') {
    drawFacetedRock(ctx, rockPoly(f.x, f.y, f.r, f.seed), track.palette.rock, 44, cam);
    return;
  }
  if (f.kind === 'rect') {
    // Shipping container, extruded: cast shadow, dark side walls, top
    // face shifted away from the camera, corrugation ribs on the top.
    const h = 46;
    const sh = shadowOffset(h);
    const top = topOffset(cam, f.x + f.w / 2, f.y + f.h / 2, h);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(f.x + sh.sx, f.y + sh.sy, f.w, f.h);
    ctx.fillStyle = shade(f.color, 0.45);
    ctx.fillRect(f.x, f.y, f.w, f.h);
    ctx.fillStyle = f.color;
    ctx.fillRect(f.x + top.ox, f.y + top.oy, f.w, f.h);
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(f.x + top.ox, f.y + top.oy, f.w, f.h);
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = f.x + 14; x < f.x + f.w - 4; x += 14) {
      ctx.moveTo(x + top.ox, f.y + 3 + top.oy);
      ctx.lineTo(x + top.ox, f.y + f.h - 3 + top.oy);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(f.x + 2 + top.ox, f.y + 2 + top.oy);
    ctx.lineTo(f.x + f.w - 2 + top.ox, f.y + 2 + top.oy);
    ctx.stroke();
    return;
  }
  if (f.kind === 'crane') {
    // Tall dockside gantry crane: long cast shadow, legs leaning away
    // from the camera, a long jib beam at the top and a hook cable.
    const sh = shadowOffset(f.h);
    const top = topOffset(cam, f.x, f.y, f.h);
    ctx.strokeStyle = 'rgba(0,0,0,0.32)';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(f.x + sh.sx * 1.6, f.y + sh.sy * 1.6);
    ctx.stroke();
    ctx.strokeStyle = '#2b2f38';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(f.x - 14, f.y + 10);
    ctx.lineTo(f.x + top.ox - 14, f.y + top.oy + 10);
    ctx.moveTo(f.x + 14, f.y + 10);
    ctx.lineTo(f.x + top.ox + 14, f.y + top.oy + 10);
    ctx.stroke();
    const jx = f.x + top.ox, jy = f.y + top.oy;
    const jdx = Math.cos(f.angle), jdy = Math.sin(f.angle);
    ctx.strokeStyle = '#c94f2e';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(jx - jdx * 70, jy - jdy * 70);
    ctx.lineTo(jx + jdx * 110, jy + jdy * 110);
    ctx.stroke();
    ctx.strokeStyle = '#2b2f38';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(jx + jdx * 110, jy + jdy * 110);
    ctx.lineTo(jx + jdx * 110, jy + jdy * 110 + 34);
    ctx.stroke();
    ctx.fillStyle = '#f5f1e6';
    ctx.fillRect(jx - 12, jy - 10, 24, 20);
    return;
  }
  if (f.kind === 'mast') {
    // Floodlight mast: angled pole shadow, pole leaning away from the
    // camera, bright lamp head and a warm pool on the ground below.
    const sh = shadowOffset(f.h);
    const top = topOffset(cam, f.x, f.y, f.h);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(f.x + sh.sx * 1.4, f.y + sh.sy * 1.4);
    ctx.stroke();
    ctx.strokeStyle = '#1d212b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(f.x + top.ox, f.y + top.oy);
    ctx.stroke();
    const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 150);
    grad.addColorStop(0, 'rgba(255,190,90,0.30)');
    grad.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 150, 0, Math.PI * 2);
    ctx.fill();
    const hx = f.x + top.ox, hy = f.y + top.oy;
    ctx.fillStyle = '#ffd27a';
    ctx.fillRect(hx - 16, hy - 6, 32, 12);
    ctx.fillStyle = '#fff6d8';
    ctx.fillRect(hx - 10, hy - 3, 20, 6);
    return;
  }
  if (f.kind === 'barge') {
    // Moored barge / tugboat: rust hull, extruded deck with containers
    // and a white cabin, waterline highlight.
    const h = 34;
    const sh = shadowOffset(h);
    const top = topOffset(cam, f.x, f.y, h);
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(-f.w / 2 + sh.sx, -f.h / 2 + sh.sy, f.w, f.h);
    ctx.fillStyle = '#5a2f22';
    ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
    ctx.fillStyle = '#7a4030';
    ctx.fillRect(-f.w / 2 + top.ox, -f.h / 2 + top.oy, f.w, f.h);
    ctx.fillStyle = '#2f6fb2';
    ctx.fillRect(-f.w / 2 + 18 + top.ox, -f.h / 2 + 12 + top.oy, 56, f.h - 24);
    ctx.fillStyle = '#e8a13c';
    ctx.fillRect(-f.w / 2 + 82 + top.ox, -f.h / 2 + 12 + top.oy, 56, f.h - 24);
    ctx.fillStyle = '#f5f1e6';
    ctx.fillRect(f.w / 2 - 52 + top.ox, -f.h / 2 + 10 + top.oy, 34, f.h - 20);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-f.w / 2 + 4, f.h / 2 - 4);
    ctx.lineTo(f.w / 2 - 4, f.h / 2 - 4);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (f.kind === 'piling') {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.arc(f.x + 4, f.y + 5, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a2a1a';
    ctx.beginPath();
    ctx.arc(f.x, f.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6b4a2a';
    ctx.beginPath();
    ctx.arc(f.x, f.y, 5, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (f.kind === 'water') {
    // Shimmering reflections: deterministic short light streaks.
    for (let i = 0; i < 16; i++) {
      const hx = hash01(f.seed * 101 + i * 17);
      const hy = hash01(f.seed * 101 + i * 29);
      const x = f.x + (hx - 0.5) * 2 * f.rx;
      const y = f.y + (hy - 0.5) * 2 * f.ry;
      const len = 26 + hash01(f.seed * 7 + i * 5) * 46;
      const a = 0.08 + hash01(f.seed * 13 + i * 3) * 0.14;
      ctx.strokeStyle = `rgba(180,220,255,${a})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - len / 2, y);
      ctx.lineTo(x + len / 2, y);
      ctx.stroke();
    }
    return;
  }
  if (f.kind === 'stand') {
    // Grandstand: shadow, dark base, seating rows with a deterministic
    // crowd speckle, and a bright extruded roof canopy.
    const h = 70;
    const sh = shadowOffset(h);
    const top = topOffset(cam, f.x, f.y, h);
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillRect(-f.w / 2 + sh.sx, -f.h / 2 + sh.sy, f.w, f.h);
    ctx.fillStyle = '#3a3f4a';
    ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
    ctx.fillStyle = '#c8ccd4';
    for (let r = 0; r < 3; r++) {
      ctx.fillRect(-f.w / 2 + 10 + top.ox, -f.h / 2 + 12 + r * 26 + top.oy, f.w - 20, 8);
    }
    for (let i = 0; i < 40; i++) {
      const cx = -f.w / 2 + 14 + hash01(Math.round(f.x) + i * 7) * (f.w - 28);
      const cy = -f.h / 2 + 16 + (i % 3) * 26 + top.oy;
      ctx.fillStyle = ['#e63946', '#2f80ed', '#f2b705', '#f5f1e6'][i % 4];
      ctx.fillRect(cx + top.ox, cy, 5, 5);
    }
    ctx.fillStyle = '#f5f1e6';
    ctx.fillRect(-f.w / 2 + top.ox, -f.h / 2 - 16 + top.oy, f.w, 14);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-f.w / 2 + top.ox, -f.h / 2 - 16 + top.oy, f.w, 14);
    ctx.restore();
    return;
  }
  if (f.kind === 'tower') {
    // Timing tower: long shadow, dark shaft leaning away from the
    // camera, wide glass cabin on top with a roof stripe and antenna.
    const sh = shadowOffset(f.h);
    const top = topOffset(cam, f.x, f.y, f.h);
    ctx.strokeStyle = 'rgba(0,0,0,0.32)';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(f.x + sh.sx * 1.5, f.y + sh.sy * 1.5);
    ctx.stroke();
    ctx.strokeStyle = '#3a3f4a';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(f.x + top.ox, f.y + top.oy);
    ctx.stroke();
    const cx = f.x + top.ox, cy = f.y + top.oy;
    ctx.fillStyle = '#f5f1e6';
    ctx.fillRect(cx - 34, cy - 18, 68, 36);
    ctx.fillStyle = '#10131a';
    ctx.fillRect(cx - 28, cy - 12, 56, 14);
    ctx.fillStyle = '#e63946';
    ctx.fillRect(cx - 34, cy - 18, 68, 6);
    ctx.strokeStyle = '#1d212b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 18);
    ctx.lineTo(cx, cy - 34);
    ctx.stroke();
    return;
  }
  if (f.kind === 'canopy') {
    // Pit canopy: shadow, dark underside, bright extruded roof, posts.
    const h = 56;
    const sh = shadowOffset(h);
    const top = topOffset(cam, f.x, f.y, h);
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.fillRect(-f.w / 2 + sh.sx, -f.h / 2 + sh.sy, f.w, f.h);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
    ctx.fillStyle = '#e63946';
    ctx.fillRect(-f.w / 2 + top.ox, -f.h / 2 + top.oy, f.w, f.h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-f.w / 2 + top.ox, -f.h / 2 + top.oy, f.w, 10);
    ctx.fillStyle = '#1d212b';
    for (const [px, py] of [[-f.w / 2 + 6, -f.h / 2 + 6], [f.w / 2 - 6, -f.h / 2 + 6], [-f.w / 2 + 6, f.h / 2 - 6], [f.w / 2 - 6, f.h / 2 - 6]]) {
      ctx.fillRect(px - 3, py - 3, 6, 6);
    }
    ctx.restore();
    return;
  }
  if (f.kind === 'rail') {
    // Armco guardrail: twin steel rails along the polyline + posts.
    const off = [];
    for (let i = 0; i < f.pts.length; i++) {
      const a = f.pts[Math.max(0, i - 1)], b = f.pts[Math.min(f.pts.length - 1, i + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      off.push([f.pts[i][0] + (-dy / len) * 8, f.pts[i][1] + (dx / len) * 8]);
    }
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#d7dbe2';
    ctx.lineWidth = 5;
    ctx.beginPath();
    f.pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
    ctx.stroke();
    ctx.strokeStyle = '#8a8f99';
    ctx.lineWidth = 3;
    ctx.beginPath();
    off.forEach((p, i) => { if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
    ctx.stroke();
    ctx.fillStyle = '#3a3f4a';
    for (let i = 0; i < f.pts.length; i += 3) {
      ctx.fillRect(f.pts[i][0] - 3, f.pts[i][1] - 2, 6, 12);
    }
    ctx.restore();
    return;
  }
  if (f.kind === 'chevron') {
    // Corner chevron board: white board, dark outline, red chevrons.
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.angle + Math.PI / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(-24 + 4, -14 + 5, 48, 28);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-24, -14, 48, 28);
    ctx.strokeStyle = '#1d212b';
    ctx.lineWidth = 2;
    ctx.strokeRect(-24, -14, 48, 28);
    ctx.fillStyle = '#e63946';
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.moveTo(k * 14 - 5, -8);
      ctx.lineTo(k * 14 + 5, 0);
      ctx.lineTo(k * 14 - 5, 8);
      ctx.lineTo(k * 14 - 1, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }
  if (f.kind === 'marshal') {
    // Marshal stand: wooden platform, extruded red roof, yellow flag.
    const h = 60;
    const top = topOffset(cam, f.x, f.y, h);
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(-20 + 5, -14 + 6, 40, 28);
    ctx.fillStyle = '#8a5a33';
    ctx.fillRect(-20, -14, 40, 28);
    ctx.fillStyle = '#e63946';
    ctx.fillRect(-22 + top.ox, -18 + top.oy, 44, 8);
    ctx.strokeStyle = '#1d212b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, -14);
    ctx.lineTo(14, -30);
    ctx.stroke();
    ctx.fillStyle = '#f2b705';
    ctx.beginPath();
    ctx.moveTo(14, -30);
    ctx.lineTo(28, -26);
    ctx.lineTo(14, -22);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }
}

/** One full frame: terrain, track, effects, cars, gantry, minimap. */
export function renderRaceFrame(renderer, state) {
  const { ctx, track } = renderer;
  const cars = state.cars;
  const player = state.raceState.playerCar;
  // Staged shots freeze their effects (smoke/sparks/skids stay put).
  if (state.raceState.phase !== 'shot' && state.raceState.phase !== 'finish') {
    updateEffects(renderer, state.dt);
  }
  // Camera: player position + velocity lookahead, smoothed. Shot scenes
  // (and the frozen finish frame) set the camera directly and freeze it.
  if (state.raceState.phase !== 'shot' && state.raceState.phase !== 'finish') {
    const look = 0.32;
    const tx = player.x + player.vx * look;
    const ty = player.y + player.vy * look;
    const cam = renderer.camera;
    cam.x += (tx - cam.x) * 0.08;
    cam.y += (ty - cam.y) * 0.08;
  }
  const cam = renderer.camera;
  const scale = cam.scale;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = track.palette.terrain;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.setTransform(scale, 0, 0, scale, VIEW_W / 2 - cam.x * scale, VIEW_H / 2 - cam.y * scale);
  // Terrain features (2.5D set-dressing: mesas, cranes, containers...).
  for (const f of track.features) drawFeature(ctx, f, cam, track);
  // Track ribbon: dark border under, asphalt on top, racing line inside.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = track.palette.asphaltEdge;
  ctx.lineWidth = track.width + 10;
  ctx.stroke(renderer.path);
  ctx.strokeStyle = track.palette.asphalt;
  ctx.lineWidth = track.width;
  ctx.stroke(renderer.path);
  ctx.strokeStyle = track.palette.racingLine;
  ctx.lineWidth = 7;
  ctx.globalAlpha = 0.55;
  ctx.stroke(renderer.path);
  ctx.globalAlpha = 1;
  // Apex curbs.
  for (const c of renderer.curbs) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.angle);
    ctx.fillStyle = c.color;
    ctx.fillRect(-9, -8, 18, 16);
    ctx.restore();
  }
  // Braking boards.
  for (const b of track.boards) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    ctx.fillStyle = track.palette.board;
    ctx.fillRect(-16, -22, 32, 20);
    ctx.fillStyle = track.palette.boardText;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.label, 0, -12);
    ctx.restore();
  }
  drawTrackAndFinishGantry(ctx, track, { band: true, gantry: false }, cam);
  drawDriftSkidsAndSparks(ctx, renderer);
  // Cars (rivals first, player last so the player sits on top).
  const ordered = [...cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const car of ordered) drawCarSilhouette25D(ctx, car, track, cam);
  // Slipstream airflow arcs bridging drafting cars to their lead car.
  drawSlipstreamArcs(ctx, cars);
  // Gantry beam above the cars.
  drawTrackAndFinishGantry(ctx, track, { band: false, gantry: true }, cam);
  // Speed streaks (screen space, above ~160 km/h).
  const kmh = unitsToKmh(Math.hypot(player.vx, player.vy));
  if (kmh > 160) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const a = Math.min(0.35, (kmh - 160) / 400);
    ctx.strokeStyle = `rgba(255,255,255,${a})`;
    ctx.lineWidth = 2;
    const cx = VIEW_W / 2, cy = VIEW_H / 2;
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const r0 = 430, r1 = 520;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.stroke();
    }
  }
  // Minimap (screen space).
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawMinimap(ctx, track, cars);
}
