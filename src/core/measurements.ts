/** Physical measurement math. Millimeters, world X right / Y from wall / Z up. No renderer dependency. */
export type Vec3 = [number, number, number];
export type Projection = 'front' | 'top' | 'side';
export type Contact = 'separated' | 'touching' | 'intersecting';
export const CONTACT_EPS = 0.05; // Numerical reporting tolerance in mm, NOT a safety clearance.

export const clean = (n: number) => (Math.abs(n) <= CONTACT_EPS ? 0 : n);
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const length = (v: Vec3) => Math.hypot(...v);
const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

export interface PhysicalMonitor {
  id: string;
  name: string;
  width: number;
  height: number;
  thickness: number;
  vesaLeft: number;
  vesaTop: number;
  vesa: Vec3;
  yaw: number;
  pitch: number;
  roll: number; // angles in radians
}

export interface MeasurementRoom {
  deskWidth: number;
  deskDepth: number;
  deskHeight: number;
  wallClearance: number;
  showShelf: boolean;
  shelfUnderside: number;
  shelfWidth: number;
  shelfDepth: number;
  wallWidth: number;
  wallHeight: number;
  eye: Vec3;
}

export interface Box {
  center: Vec3;
  axes: Vec3[];
  half: Vec3;
  corners: Vec3[];
  frontCorners: Vec3[];
  frontCenter: Vec3;
  normal: Vec3;
  vesa: Vec3;
  min: Vec3;
  max: Vec3;
}

/** Matches the scene Euler YXZ convention: local roll, then pitch, then yaw. */
export function rotate(v: Vec3, p: Pick<PhysicalMonitor, 'yaw' | 'pitch' | 'roll'>): Vec3 {
  const cr = Math.cos(p.roll);
  const sr = Math.sin(p.roll);
  const cp = Math.cos(p.pitch);
  const sp = Math.sin(p.pitch);
  const cy = Math.cos(p.yaw);
  const sy = Math.sin(p.yaw);
  const x = cr * v[0] - sr * v[2];
  const z = sr * v[0] + cr * v[2];
  const height = cp * z - sp * v[1];
  const depth = sp * z + cp * v[1];
  return [cy * x + sy * depth, -sy * x + cy * depth, height];
}

export function monitorBox(p: Omit<PhysicalMonitor, 'id' | 'name'>): Box {
  const point = (v: Vec3) => add(rotate(v, p), p.vesa);
  const corners = Array.from({ length: 8 }, (_, i) =>
    point([
      (i & 1 ? p.width : 0) - p.vesaLeft,
      i & 2 ? p.thickness : 0,
      p.vesaTop - (i & 4 ? 0 : p.height),
    ]),
  );
  return {
    corners,
    frontCorners: corners.filter((_, i) => i & 2),
    vesa: [...p.vesa],
    center: point([p.width / 2 - p.vesaLeft, p.thickness / 2, p.vesaTop - p.height / 2]),
    frontCenter: point([p.width / 2 - p.vesaLeft, p.thickness, p.vesaTop - p.height / 2]),
    axes: [rotate([1, 0, 0], p), rotate([0, 1, 0], p), rotate([0, 0, 1], p)],
    normal: rotate([0, 1, 0], p),
    half: [p.width / 2, p.thickness / 2, p.height / 2],
    min: [0, 1, 2].map(axis => Math.min(...corners.map(c => c[axis]))) as Vec3,
    max: [0, 1, 2].map(axis => Math.max(...corners.map(c => c[axis]))) as Vec3,
  };
}

const edges = (b: Box): [Vec3, Vec3][] =>
  b.corners.flatMap((p, i) =>
    [1, 2, 4].filter(bit => !(i & bit)).map(bit => [p, b.corners[i | bit]] as [Vec3, Vec3]),
  );

function closestOnBox(p: Vec3, b: Box): Vec3 {
  const d = sub(p, b.center);
  return b.axes.reduce(
    (q, axis, i) => add(q, scale(axis, clamp(dot(d, axis), -b.half[i], b.half[i]))),
    [...b.center] as Vec3,
  );
}

/** Minimize the segment-pair quadratic over [0,1]^2 (Eberly / Geometric Tools derivation). */
export function closestSegments(p: Vec3, q: Vec3, r: Vec3, s: Vec3): [Vec3, Vec3] {
  const u = sub(q, p);
  const v = sub(s, r);
  const w = sub(p, r);
  const a = dot(u, u);
  const b = dot(u, v);
  const c = dot(v, v);
  const d = dot(u, w);
  const e = dot(v, w);
  const candidates: [number, number][] = [
    [0, c ? clamp(e / c) : 0],
    [1, c ? clamp((b + e) / c) : 0],
    [a ? clamp(-d / a) : 0, 0],
    [a ? clamp((b - d) / a) : 0, 1],
  ];
  const uv = cross(u, v);
  const determinant = dot(uv, uv);
  if (determinant > 1e-24 * a * c) {
    const t = (b * e - c * d) / determinant;
    const k = (a * e - b * d) / determinant;
    if (t >= 0 && t <= 1 && k >= 0 && k <= 1) candidates.push([t, k]);
  }
  let best: [Vec3, Vec3] = [p, r];
  let distance = Infinity;
  for (const [t, k] of candidates) {
    const pair: [Vec3, Vec3] = [add(p, scale(u, t)), add(r, scale(v, k))];
    const next = length(sub(...pair));
    if (next < distance) {
      best = pair;
      distance = next;
    }
  }
  return best;
}

export interface Clearance {
  distance: number;
  status: Contact;
  points: [Vec3, Vec3] | null;
}

export function boxClearance(a: Box, b: Box): Clearance {
  const axes = [...a.axes, ...b.axes, ...a.axes.flatMap(u => b.axes.map(v => cross(u, v)))];
  let separation = -Infinity;
  for (const raw of axes) {
    const norm = length(raw);
    if (norm < 1e-12) continue;
    const axis = scale(raw, 1 / norm);
    const radius = (box: Box) => box.axes.reduce((n, u, i) => n + box.half[i] * Math.abs(dot(axis, u)), 0);
    separation = Math.max(separation, Math.abs(dot(sub(a.center, b.center), axis)) - radius(a) - radius(b));
  }
  if (separation < -CONTACT_EPS) return { distance: 0, status: 'intersecting', points: null };
  let distance = Infinity;
  let points: [Vec3, Vec3] = [a.center, b.center];
  const consider = (pair: [Vec3, Vec3]) => {
    const d = length(sub(...pair));
    if (d < distance) {
      distance = d;
      points = pair;
    }
  };
  for (const p of a.corners) consider([p, closestOnBox(p, b)]);
  for (const p of b.corners) consider([closestOnBox(p, a), p]);
  const aEdges = edges(a);
  const bEdges = edges(b);
  for (const [p, q] of aEdges) {
    for (const [r, s] of bEdges) consider(closestSegments(p, q, r, s));
  }
  return { distance: clean(distance), status: distance <= CONTACT_EPS ? 'touching' : 'separated', points };
}

type Vec2 = [number, number];
const cross2 = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function hull(points: Vec2[]): Vec2[] {
  const sorted = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Vec2[]) => {
    const result: Vec2[] = [];
    for (const p of list) {
      while (result.length >= 2 && cross2(result[result.length - 2], result[result.length - 1], p) <= 1e-9) {
        result.pop();
      }
      result.push(p);
    }
    return result.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.slice().reverse())];
}

export const projectionAxes: Record<Projection, [number, number]> = {
  front: [0, 2],
  top: [0, 1],
  side: [1, 2],
};

function polygonClearance(a: Vec2[], b: Vec2[]): Clearance {
  let separation = -Infinity;
  for (const polygon of [a, b]) {
    for (let i = 0; i < polygon.length; i++) {
      const p = polygon[i];
      const q = polygon[(i + 1) % polygon.length];
      const n: Vec2 = [p[1] - q[1], q[0] - p[0]];
      const len = Math.hypot(...n);
      if (len < 1e-12) continue;
      const interval = (shape: Vec2[]) => shape.map(v => (v[0] * n[0] + v[1] * n[1]) / len);
      const pa = interval(a);
      const pb = interval(b);
      separation = Math.max(separation, Math.min(...pb) - Math.max(...pa), Math.min(...pa) - Math.max(...pb));
    }
  }
  if (separation < -CONTACT_EPS) return { distance: 0, status: 'intersecting', points: null };
  let distance = Infinity;
  let points: [Vec3, Vec3] | null = null;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      const pair = closestSegments(
        [...a[i], 0],
        [...a[(i + 1) % a.length], 0],
        [...b[j], 0],
        [...b[(j + 1) % b.length], 0],
      );
      const d = length(sub(...pair));
      if (d < distance) {
        distance = d;
        points = pair;
      }
    }
  }
  return { distance: clean(distance), status: distance <= CONTACT_EPS ? 'touching' : 'separated', points };
}

export function projectedClearance(a: Box, b: Box, view: Projection): Clearance {
  const [x, y] = projectionAxes[view];
  return polygonClearance(
    hull(a.corners.map(p => [p[x], p[y]])),
    hull(b.corners.map(p => [p[x], p[y]])),
  );
}

function overlapsFootprint(box: Box, x0: number, x1: number, y0: number, y1: number) {
  return polygonClearance(hull(box.corners.map(p => [p[0], p[1]])), [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]).distance === 0;
}

const extremum = (points: Vec3[], axis: number, max = false) =>
  points.reduce((a, b) => ((max ? b[axis] > a[axis] : b[axis] < a[axis]) ? b : a));

export interface MonitorMeasurements {
  id: string;
  name: string;
  index: number;
  box: Box;
  wall: {
    frontCenter: number;
    frontNearest: number;
    frontFarthest: number;
    bodyNearest: number;
    nearestFrontPoint: Vec3;
    nearestBodyPoint: Vec3;
  };
  desk: { clearance: number; point: Vec3; overFootprint: boolean };
  shelf: { clearance: number; point: Vec3; overFootprint: boolean };
  overhang: { left: number; right: number; wallLeft: number; wallRight: number; wallTop: number };
  facingError: number | null;
}

export interface PairMeasurements {
  aId: string;
  bId: string;
  aName: string;
  bName: string;
  aIndex: number;
  bIndex: number;
  physical: Clearance;
  projected: Record<Projection, Clearance>;
  frontDepthDifference: number;
  centerHeightDifference: number;
  topDifference: number;
  bottomDifference: number;
}

export interface SetupMeasurements {
  monitors: MonitorMeasurements[];
  byId: Record<string, MonitorMeasurements>;
  pairs: PairMeasurements[];
  room: MeasurementRoom;
}

export function measureMonitor(
  box: Box,
  room: MeasurementRoom,
  meta: { id: string; name: string; index: number } = { id: 'm', name: 'Display', index: 1 },
): MonitorMeasurements {
  const bottom = extremum(box.corners, 2);
  const top = extremum(box.corners, 2, true);
  const nearest = extremum(box.frontCorners, 1);
  const farthest = extremum(box.frontCorners, 1, true);
  const target = sub(room.eye, box.frontCenter);
  const n = box.normal;
  const facingError =
    Math.hypot(n[0], n[1]) * Math.hypot(target[0], target[1]) < 1e-10
      ? null
      : (Math.atan2(n[0] * target[1] - n[1] * target[0], n[0] * target[0] + n[1] * target[1]) * 180) / Math.PI;
  return {
    id: meta.id,
    name: meta.name,
    index: meta.index,
    box,
    wall: {
      frontCenter: clean(box.frontCenter[1]),
      frontNearest: clean(nearest[1]),
      frontFarthest: clean(farthest[1]),
      bodyNearest: clean(box.min[1]),
      nearestFrontPoint: nearest,
      nearestBodyPoint: extremum(box.corners, 1),
    },
    desk: {
      clearance: clean(bottom[2] - room.deskHeight),
      point: bottom,
      overFootprint: overlapsFootprint(box, 0, room.deskWidth, room.wallClearance, room.wallClearance + room.deskDepth),
    },
    shelf: {
      clearance: clean(room.shelfUnderside - top[2]),
      point: top,
      overFootprint:
        room.showShelf &&
        overlapsFootprint(
          box,
          (room.deskWidth - room.shelfWidth) / 2,
          (room.deskWidth + room.shelfWidth) / 2,
          0,
          room.shelfDepth,
        ),
    },
    overhang: {
      left: clean(Math.max(0, -box.min[0])),
      right: clean(Math.max(0, box.max[0] - room.deskWidth)),
      wallLeft: clean(Math.max(0, (room.deskWidth - room.wallWidth) / 2 - box.min[0])),
      wallRight: clean(Math.max(0, box.max[0] - (room.deskWidth + room.wallWidth) / 2)),
      wallTop: clean(Math.max(0, box.max[2] - room.wallHeight)),
    },
    facingError,
  };
}

export function measureSetup(monitors: PhysicalMonitor[], room: MeasurementRoom): SetupMeasurements {
  const measured = monitors.map((m, i) =>
    measureMonitor(monitorBox(m), room, { id: m.id, name: m.name, index: i + 1 }),
  );
  const byId: Record<string, MonitorMeasurements> = {};
  for (const item of measured) byId[item.id] = item;

  const pairs: PairMeasurements[] = [];
  for (let i = 0; i < measured.length; i++) {
    for (let j = i + 1; j < measured.length; j++) {
      const a = measured[i];
      const b = measured[j];
      pairs.push({
        aId: a.id,
        bId: b.id,
        aName: a.name,
        bName: b.name,
        aIndex: a.index,
        bIndex: b.index,
        physical: boxClearance(a.box, b.box),
        projected: {
          front: projectedClearance(a.box, b.box, 'front'),
          top: projectedClearance(a.box, b.box, 'top'),
          side: projectedClearance(a.box, b.box, 'side'),
        },
        frontDepthDifference: clean(a.box.frontCenter[1] - b.box.frontCenter[1]),
        centerHeightDifference: clean(a.box.frontCenter[2] - b.box.frontCenter[2]),
        topDifference: clean(a.box.max[2] - b.box.max[2]),
        bottomDifference: clean(a.box.min[2] - b.box.min[2]),
      });
    }
  }

  return { monitors: measured, byId, pairs, room };
}
