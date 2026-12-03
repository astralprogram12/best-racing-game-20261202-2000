// Cinderline GP — tracks.js
// Procedural closed-circuit definitions: every track is a Catmull-Rom spline
// sampled into a ribbon with curvature, checkpoints and braking boards.
// One world unit is half a metre; speeds are stored in km/h and converted
// where the physics needs world units per second.

export const TRACK_CATALOG = [
  {
    id: 'saffron',
    name: 'Saffron Switchback',
    tag: 'MEDITERRANEAN CANYON · GOLDEN HOUR',
    laps: 3,
    width: 150,
    palette: {
      terrain: '#c98a4b',
      terrainDark: '#b57a3e',
      terrainLight: '#d99b66',
      asphalt: '#262a34',
      asphaltEdge: '#1d212b',
      racingLine: '#14171f',
      curbA: '#e63946',
      curbB: '#ffffff',
      board: '#ffffff',
      boardText: '#1d212b',
      water: '#2fa8a0',
      rock: '#8a5a33',
      gantryShadow: 0.35,
    },
    // Boomerang + hairpin: long start straight (bottom), sweeping right side,
    // S-chicane across the top, Kiln Hairpin down the left. Points are
    // ordered so the loop closes smoothly (no kink at the start line).
    points: [
      [950, 2250], [1400, 2300], [2100, 2300], [2800, 2220], [3300, 1900],
      [3500, 1450], [3400, 950], [3000, 620], [2400, 520], [1900, 640],
      [1500, 480], [1000, 600], [650, 950], [520, 1400], [520, 1850], [650, 2180],
    ],
    features: [
      { kind: 'blob', x: 2900, y: 300, rx: 700, ry: 220, color: '#2fa8a0' },
      { kind: 'blob', x: 3300, y: 2600, rx: 520, ry: 200, color: '#8a5a33', shadow: true, mesa: true },
      { kind: 'blob', x: 900, y: 300, rx: 420, ry: 180, color: '#8a5a33', shadow: true, mesa: true },
      { kind: 'blob', x: 1800, y: 2700, rx: 600, ry: 180, color: '#b57a3e', shadow: true, mesa: true },
      // Cliff face hugging the outside of the Kiln Hairpin (left side).
      { kind: 'blob', x: 280, y: 1750, rx: 260, ry: 320, color: '#8a5a33', shadow: true, mesa: true },
      // Faceted desert boulders with crisp shadows (race frame).
      { kind: 'boulder', x: 280, y: 2380, r: 64, seed: 11 },
      { kind: 'boulder', x: 1180, y: 2460, r: 78, seed: 23 },
      { kind: 'boulder', x: 180, y: 2050, r: 52, seed: 37 },
      // Marshal stands: one inside the Kiln Hairpin, one on the bottom straight.
      { kind: 'marshal', x: 735, y: 2075, angle: 0.6 },
      { kind: 'marshal', x: 1500, y: 2450, angle: 0 },
    ],
  },
  {
    id: 'saltflat',
    name: 'Saltflat Needle',
    tag: 'HIGH-SPEED SALT LAKE · HIGH NOON',
    laps: 3,
    width: 150,
    palette: {
      terrain: '#d9b96a',
      terrainDark: '#c4a456',
      terrainLight: '#e8cd8a',
      asphalt: '#1e2129',
      asphaltEdge: '#12141a',
      racingLine: '#12141a',
      curbA: '#e86a1c',
      curbB: '#ffffff',
      board: '#ffffff',
      boardText: '#1d212b',
      water: '#2f6fb2',
      rock: '#c9c2ae',
      gantryShadow: 0.55,
    },
    // Twin-needle oval: long slipstream straights, two semicircular hairpins
    // at the ends. Each tip is a true semicircle (radius ~200) so the
    // spline turns smoothly with no kink at either needle.
    points: [
      [750, 1350], [1700, 1300], [2300, 1300], [3250, 1350], [3400, 1400],
      [3450, 1550], [3400, 1700], [3250, 1750], [2300, 1800], [1700, 1800],
      [750, 1750], [600, 1700], [550, 1550], [600, 1400],
    ],
    features: [
      { kind: 'blob', x: 2000, y: 1550, rx: 900, ry: 130, color: '#2f6fb2' },
      { kind: 'blob', x: 2000, y: 900, rx: 1100, ry: 160, color: '#e3cd96' },
      { kind: 'blob', x: 2000, y: 2100, rx: 1000, ry: 150, color: '#e3cd96' },
      // Extruded pit-side structures along the top straight (start frame):
      // timing tower, grandstand and a pit canopy, all casting shadows.
      { kind: 'tower', x: 850, y: 1040, h: 200 },
      { kind: 'stand', x: 1220, y: 1070, w: 340, h: 95, angle: 0 },
      { kind: 'canopy', x: 520, y: 1100, w: 190, h: 85, angle: 0 },
    ],
  },
  {
    id: 'harbor',
    name: 'Harbor Dockyard',
    tag: 'WATERFRONT CIRCUIT · DUSK FLOODLIGHTS',
    laps: 3,
    width: 150,
    palette: {
      terrain: '#16384c',
      terrainDark: '#0f2a3a',
      terrainLight: '#1e4a63',
      asphalt: '#20242e',
      asphaltEdge: '#15181f',
      racingLine: '#10131a',
      curbA: '#e63946',
      curbB: '#ffffff',
      board: '#ffffff',
      boardText: '#1d212b',
      water: '#0e2f45',
      rock: '#c94f2e',
      gantryShadow: 0.35,
    },
    // Technical pier loop: 90-degree corners, a double-apex quay at the
    // bottom right, container barriers hugging the outside. Rounded
    // top-left corner so the loop closes smoothly at the start line.
    points: [
      [800, 700], [1800, 620], [2600, 680], [3150, 950], [3300, 1500],
      [3100, 1980], [2650, 2130], [2000, 2100], [1250, 2150], [750, 2000],
      [520, 1500], [560, 1000],
    ],
    features: [
      { kind: 'rect', x: 3400, y: 700, w: 260, h: 90, color: '#c94f2e' },
      { kind: 'rect', x: 3400, y: 900, w: 200, h: 90, color: '#2f6fb2' },
      { kind: 'rect', x: 3400, y: 1600, w: 240, h: 90, color: '#e8a13c' },
      { kind: 'rect', x: 200, y: 700, w: 200, h: 90, color: '#2f6fb2' },
      { kind: 'rect', x: 200, y: 1600, w: 220, h: 90, color: '#c94f2e' },
      // Stacked containers crowding the quay (cover frame, right side).
      { kind: 'rect', x: 3450, y: 1850, w: 260, h: 90, color: '#e8a13c' },
      { kind: 'rect', x: 3480, y: 1960, w: 220, h: 90, color: '#2f6fb2' },
      { kind: 'rect', x: 3250, y: 2240, w: 240, h: 90, color: '#c94f2e' },
      // Tall dockside gantry cranes (cover frame, top-left and right).
      { kind: 'crane', x: 2750, y: 1700, h: 190, angle: -0.4 },
      { kind: 'crane', x: 3600, y: 1750, h: 210, angle: 0.3 },
      // Floodlight masts flanking the apex (cover frame).
      { kind: 'mast', x: 3400, y: 2100, h: 150 },
      { kind: 'mast', x: 2900, y: 1800, h: 150 },
      // Moored barge in the harbor basin (cover frame, bottom-left): the
      // 1.40x cover camera frames the basin between the track edge and the
      // minimap, so the barge sits in-frame with warm amber reflections.
      { kind: 'barge', x: 2800, y: 1925, w: 280, h: 80, angle: 0.15 },
      { kind: 'barge', x: 2950, y: 2280, w: 140, h: 60, angle: -0.2 },
      // Pier pilings around the barge.
      { kind: 'piling', x: 2700, y: 1900 },
      { kind: 'piling', x: 2970, y: 1970 },
      { kind: 'piling', x: 2880, y: 2245 },
      { kind: 'piling', x: 3020, y: 2290 },
      // Shimmering harbor water under the barge (cover frame, bottom-left).
      { kind: 'water', x: 2810, y: 1940, rx: 340, ry: 100, seed: 7 },
      { kind: 'blob', x: 2000, y: 1350, rx: 700, ry: 320, color: '#0e2f45' },
    ],
  },
];

const SAMPLES_PER_SEGMENT = 24;

/** One Catmull-Rom point on the segment P1->P2, neighbours P0 and P3. */
function catmullRom(p0, p1, p2, p3, u) {
  // Centripetal Catmull-Rom (alpha = 0.5), Barry-Goldman form. Unlike the
  // uniform variant this cannot loop or cusp when control points are
  // unevenly spaced (long straights next to tight hairpin tips).
  const d01 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const d12 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  const d23 = Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
  const t0 = 0;
  const t1 = t0 + Math.pow(d01, 0.5);
  const t2 = t1 + Math.pow(d12, 0.5);
  const t3 = t2 + Math.pow(d23, 0.5);
  const tt = t1 + (t2 - t1) * u;
  const lerp = (a, b, k) => a + (b - a) * k;
  const a1x = lerp(p0[0], p1[0], (tt - t0) / (t1 - t0));
  const a1y = lerp(p0[1], p1[1], (tt - t0) / (t1 - t0));
  const a2x = lerp(p1[0], p2[0], (tt - t1) / (t2 - t1));
  const a2y = lerp(p1[1], p2[1], (tt - t1) / (t2 - t1));
  const a3x = lerp(p2[0], p3[0], (tt - t2) / (t3 - t2));
  const a3y = lerp(p2[1], p3[1], (tt - t2) / (t3 - t2));
  const b1x = lerp(a1x, a2x, (tt - t0) / (t2 - t0));
  const b1y = lerp(a1y, a2y, (tt - t0) / (t2 - t0));
  const b2x = lerp(a2x, a3x, (tt - t1) / (t3 - t1));
  const b2y = lerp(a2y, a3y, (tt - t1) / (t3 - t1));
  return [lerp(b1x, b2x, (tt - t1) / (t2 - t1)), lerp(b1y, b2y, (tt - t1) / (t2 - t1))];
}

/** Deterministic 0..1 hash from an integer seed (no Math.random in geometry). */
function hash01(n) {
  let t = (n * 2654435761) >>> 0;
  t ^= t >>> 13; t = Math.imul(t, 0x5bd1e995); t ^= t >>> 15;
  return (t >>> 0) / 4294967296;
}

/**
 * Faceted polygon around (cx, cy): n vertices, radii jittered by hash so
 * mesas and boulders read as chiseled rock, not smooth blobs. The same
 * seed always yields the same polygon.
 */
function facetedPoly(cx, cy, rx, ry, n, seed) {
  const pts = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + hash01(seed + k * 7) * 0.35;
    const rr = 0.8 + hash01(seed + k * 13) * 0.28;
    pts.push([cx + Math.cos(a) * rx * rr, cy + Math.sin(a) * ry * rr]);
  }
  return pts;
}

/** Sample a closed Catmull-Rom spline through the control points. */
function sampleSpline(points) {
  const out = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let k = 0; k < SAMPLES_PER_SEGMENT; k++) {
      out.push(catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
    }
  }
  return out;
}

/** Wrap an arc-length distance into [0, length). */
function wrapS(s, length) {
  let v = s % length;
  if (v < 0) v += length;
  return v;
}

/** Build the full drivable geometry for a track id. */
export function buildTrackGeometry(trackId) {
  const def = TRACK_CATALOG.find((t) => t.id === trackId) || TRACK_CATALOG[0];
  const raw = sampleSpline(def.points);
  const samples = [];
  let length = 0;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const seg = Math.hypot(dx, dy);
    samples.push({ x: a[0], y: a[1], dist: length, angle: Math.atan2(dy, dx), curv: 0 });
    length += seg;
  }
  // Signed curvature from the heading change across neighbours.
  for (let i = 0; i < samples.length; i++) {
    const prev = samples[(i - 1 + samples.length) % samples.length];
    const next = samples[(i + 1) % samples.length];
    let d = next.angle - prev.angle;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const ds = Math.max(1, next.dist - prev.dist + (next.dist < prev.dist ? length : 0));
    samples[i].curv = d / ds;
  }
  // World bounds (for camera clamping and the minimap).
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x); minY = Math.min(minY, s.y);
    maxX = Math.max(maxX, s.x); maxY = Math.max(maxY, s.y);
  }
  const bounds = { minX: minX - 260, minY: minY - 260, maxX: maxX + 260, maxY: maxY + 260 };
  // Checkpoints at quarter distance (start/finish is checkpoint 0).
  const checkpoints = [0, length * 0.25, length * 0.5, length * 0.75];
  // Braking boards before the sharpest corners: find curvature peaks and
  // hang 150m / 100m / 50m boards (300 / 200 / 100 world units) ahead.
  const boards = [];
  const cornerAt = [];
  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i].curv) > 0.0016) cornerAt.push(i);
  }
  // Group consecutive corner samples into one corner each.
  const corners = [];
  for (const i of cornerAt) {
    const last = corners[corners.length - 1];
    if (last && i - last.end <= 6) last.end = i;
    else corners.push({ start: i, end: i });
  }
  for (const c of corners) {
    const mid = samples[Math.floor((c.start + c.end) / 2)];
    const peak = Math.max(...samples.slice(c.start, c.end + 1).map((s) => Math.abs(s.curv)));
    if (peak < 0.0022) continue;
    for (const [label, back] of [['150', 300], ['100', 200], ['50', 100]]) {
      boards.push({ s: wrapS(mid.dist - back, length), label, x: 0, y: 0, angle: 0 });
    }
  }
  for (const b of boards) {
    const p = sampleTrackSpline({ samples, length }, b.s);
    b.x = p.x; b.y = p.y; b.angle = p.angle;
  }
  // Grid slots: 3 rows of 2 behind the start line, staggered.
  const grid = [];
  for (let row = 0; row < 3; row++) {
    for (let side = 0; side < 2; side++) {
      const s = wrapS(length - 90 - row * 80, length);
      const p = sampleTrackSpline({ samples, length }, s);
      const nx = -Math.sin(p.angle);
      const ny = Math.cos(p.angle);
      const off = (side === 0 ? -38 : 38);
      grid.push({ x: p.x + nx * off, y: p.y + ny * off, angle: p.angle, s });
    }
  }
  const start = sampleTrackSpline({ samples, length }, 0);
  // 2.5D trackside set-dressing, computed from the geometry so it always
  // sits exactly on the track (deterministic: same inputs, same output).
  const features = def.features.map((f) => {
    if (!f.mesa) return f;
    // Smooth rock blob -> faceted, chiseled mesa with a lit top plane.
    return {
      kind: 'mesa',
      pts: facetedPoly(f.x, f.y, f.rx, f.ry, 7, Math.round(f.x) * 3 + Math.round(f.y)),
      top: f.color,
      h: Math.round(120 + f.rx * 0.25),
    };
  });
  if (def.id === 'saffron') {
    // Kiln Hairpin guardrail + chevron boards on the OUTSIDE of the
    // sharpest corner (outside = -sign(curv) * normal).
    let peak = 0, peakCurv = 0;
    for (const s of samples) {
      if (Math.abs(s.curv) > peakCurv) { peakCurv = Math.abs(s.curv); peak = s.dist; }
    }
    const peakPose = sampleTrackSpline({ samples, length }, peak);
    const out = -Math.sign(peakPose.curv) || 1;
    const railPts = [];
    for (let ds = -380; ds <= 380; ds += 55) {
      const p = sampleTrackSpline({ samples, length }, peak + ds);
      const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
      railPts.push([p.x + nx * out * (def.width / 2 + 36), p.y + ny * out * (def.width / 2 + 36)]);
    }
    features.push({ kind: 'rail', pts: railPts });
    for (const ds of [-200, 320, 460, 600]) {
      const p = sampleTrackSpline({ samples, length }, peak + ds);
      const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
      features.push({
        kind: 'chevron',
        x: p.x + nx * out * (def.width / 2 + 64),
        y: p.y + ny * out * (def.width / 2 + 64),
        angle: p.angle,
      });
    }
  }
  return {
    id: def.id, name: def.name, tag: def.tag, laps: def.laps, width: def.width,
    palette: def.palette, features, samples, length, bounds,
    checkpoints, boards, grid, start,
  };
}

/** Pose on the centreline at arc-length s (wraps around the loop). */
export function sampleTrackSpline(track, s) {
  const { samples, length } = track;
  const target = wrapS(s, length);
  // Binary search the cumulative distances.
  let lo = 0, hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].dist <= target) lo = mid;
    else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % samples.length];
  const span = (b.dist - a.dist + (b.dist < a.dist ? length : 0)) || 1;
  const t = Math.min(1, Math.max(0, (target - a.dist) / span));
  let dAngle = b.angle - a.angle;
  while (dAngle > Math.PI) dAngle -= 2 * Math.PI;
  while (dAngle < -Math.PI) dAngle += 2 * Math.PI;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle + dAngle * t,
    curv: a.curv + (b.curv - a.curv) * t,
    s: target,
  };
}

/** Nearest centreline sample to a point: arc-length, distance and side. */
export function nearestOnTrack(track, x, y) {
  const { samples, length } = track;
  let best = 0, bestD = Infinity;
  for (let i = 0; i < samples.length; i += 2) {
    const dx = samples[i].x - x, dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  // Refine around the coarse winner.
  for (let k = -2; k <= 2; k++) {
    const i = (best + k + samples.length) % samples.length;
    const dx = samples[i].x - x, dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  const s = samples[best];
  const nx = -Math.sin(s.angle), ny = Math.cos(s.angle);
  const side = (x - s.x) * nx + (y - s.y) * ny;
  return { s: s.dist, dist: Math.sqrt(bestD), side, angle: s.angle, curv: s.curv };
}

/** Surface under a point: asphalt, curb, gravel, wall or open terrain. */
export function classifyTrackSurface(track, x, y) {
  const near = nearestOnTrack(track, x, y);
  const half = track.width / 2;
  const ad = Math.abs(near.side);
  if (ad <= half - 12) return 'asphalt';
  if (ad <= half + 16) return 'curb';
  if (ad <= half + 130) return 'gravel';
  return 'wall';
}
