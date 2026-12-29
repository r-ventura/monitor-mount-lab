import type { MonitorMeasurements, PairMeasurements, Projection, SetupMeasurements, Vec3 } from './measurements';
import { add, clean, projectionAxes, scale } from './measurements';

export type MeasurementVisibility = 'off' | 'contextual' | 'all';
export type MeasurementView = 'perspective' | Projection;
export interface EditImpact {
  height?: boolean;
  depth?: boolean;
  lateral?: boolean;
  rotation?: boolean;
}

export interface Dimension {
  id: string;
  label: string;
  a: Vec3;
  b: Vec3;
  value: number | null;
  unit?: 'degrees';
  notice?: string;
  highlighted?: boolean;
}

export const formatCm = (mm: number) =>
  (clean(mm) / 10).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function dimensionText(d: Dimension) {
  return d.notice
    ? `${d.label}: ${d.notice}`
    : `${d.label} ${d.unit === 'degrees' ? `${d.value!.toFixed(1)}°` : `${formatCm(d.value!)} cm`}`;
}

function closestPairForMonitor(m: SetupMeasurements, selectedId: string | null): PairMeasurements | null {
  if (!m.pairs.length) return null;
  const relevant = selectedId
    ? m.pairs.filter(p => p.aId === selectedId || p.bId === selectedId)
    : m.pairs;
  const pool = relevant.length ? relevant : m.pairs;
  return pool.reduce((best, cur) => (cur.physical.distance < best.physical.distance ? cur : best), pool[0]);
}

export function selectDimensions(
  m: SetupMeasurements,
  view: MeasurementView,
  visibility: MeasurementVisibility,
  selectedId: string | null,
  impact: EditImpact | null = null,
): Dimension[] {
  if (visibility === 'off' || !m.monitors.length) return [];
  const list: Dimension[] = [];
  const all = visibility === 'all';
  const push = (d: Dimension) => {
    if (!list.some(p => p.id === d.id)) list.push(d);
  };

  const buildForMonitor = (n: MonitorMeasurements) => {
    const editing = n.id === selectedId ? impact : null;
    const wall = (center = false): Dimension => {
      const p =
        center || Math.abs(n.wall.frontNearest - n.wall.frontCenter) < 0.05
          ? n.box.frontCenter
          : n.wall.nearestFrontPoint;
      return {
        id: `${n.id}-wall`,
        label: `wall`,
        a: [p[0], 0, p[2]],
        b: p,
        value: center ? n.wall.frontCenter : n.wall.frontNearest,
        highlighted: !!(editing?.depth || editing?.rotation),
      };
    };
    const desk = (): Dimension => ({
      id: `${n.id}-desk`,
      label: `desk`,
      a: [n.desk.point[0], n.desk.point[1], m.room.deskHeight],
      b: n.desk.point,
      value: n.desk.clearance,
      highlighted: !!(editing?.height || editing?.rotation),
    });
    const shelf = (): Dimension => ({
      id: `${n.id}-shelf`,
      label: `shelf`,
      a: n.shelf.point,
      b: [n.shelf.point[0], n.shelf.point[1], m.room.shelfUnderside],
      value: n.shelf.clearance,
      highlighted: !!(editing?.height || editing?.rotation),
    });
    return { n, wall, desk, shelf };
  };

  const primaryPair = closestPairForMonitor(m, selectedId);

  const pushProjectedGap = (pair: PairMeasurements, projection: Projection) => {
    const c = pair.projected[projection];
    const axis = projectionAxes[projection];
    const aBox = m.byId[pair.aId].box;
    const bBox = m.byId[pair.bId].box;
    const center = scale(add(aBox.center, bBox.center), 0.5);
    const unproject = (p: Vec3): Vec3 => {
      const v: Vec3 = [...center];
      v[axis[0]] = p[0];
      v[axis[1]] = p[1];
      return v;
    };
    push({
      id: `${pair.aId}-${pair.bId}-${projection}-gap`,
      label: `gap`,
      a: c.points ? unproject(c.points[0]) : center,
      b: c.points ? unproject(c.points[1]) : center,
      value: c.distance,
      notice: c.status === 'intersecting' ? 'overlap' : c.status === 'touching' ? 'touching' : undefined,
      highlighted: !!(impact?.lateral || impact?.height || impact?.depth || impact?.rotation),
    });
  };

  const pushPhysicalGap = (pair: PairMeasurements) => {
    const c = pair.physical;
    const aBox = m.byId[pair.aId].box;
    const bBox = m.byId[pair.bId].box;
    const center = scale(add(aBox.center, bBox.center), 0.5);
    push({
      id: `${pair.aId}-${pair.bId}-physical-gap`,
      label: `gap`,
      a: c.points?.[0] ?? center,
      b: c.points?.[1] ?? center,
      value: c.distance,
      notice: c.status === 'intersecting' ? 'intersecting' : c.status === 'touching' ? 'touching' : undefined,
      highlighted: !!(impact?.depth || impact?.height || impact?.lateral || impact?.rotation),
    });
  };

  const pushOverhang = (n: MonitorMeasurements) => {
    for (const side of ['left', 'right'] as const) {
      if (!n.overhang[side]) continue;
      const p = n.box.corners.reduce((a, b) => ((side === 'left' ? b[0] < a[0] : b[0] > a[0]) ? b : a));
      push({
        id: `${n.id}-${side}-overhang`,
        label: `#${n.index} ${side} overhang`,
        a: p,
        b: [side === 'left' ? 0 : m.room.deskWidth, p[1], p[2]],
        value: n.overhang[side],
        highlighted: !!(impact?.lateral || impact?.rotation),
      });
    }
  };

  const selectedMonitor = selectedId ? m.byId[selectedId] ?? null : null;

  if (view === 'perspective') {
    if (!selectedMonitor) return [];
    const s = buildForMonitor(selectedMonitor);
    if (impact?.lateral && !impact.height && !impact.depth && !impact.rotation) {
      if (primaryPair) pushPhysicalGap(primaryPair);
      if (s.n.overhang.left || s.n.overhang.right) pushOverhang(s.n);
      else {
        const p = s.n.box.corners.reduce((a, b) => (b[0] < a[0] ? b : a));
        push({
          id: `${s.n.id}-desk-left-margin`,
          label: `#${s.n.index} desk left`,
          a: [0, p[1], p[2]],
          b: p,
          value: p[0],
          highlighted: true,
        });
      }
    } else if (impact?.height && !impact.depth && !impact.rotation) {
      push(s.desk());
      if (m.room.showShelf) push(s.shelf());
    } else if (impact?.depth && !impact.height && !impact.rotation) {
      push(s.wall());
      if (primaryPair) pushPhysicalGap(primaryPair);
    } else {
      push(s.wall());
      push(s.desk());
    }
    return list.slice(0, 2);
  }

  if (view === 'front') {
    if (selectedMonitor) push(buildForMonitor(selectedMonitor).desk());
    if (primaryPair) pushProjectedGap(primaryPair, 'front');
    for (const mon of selectedMonitor ? [selectedMonitor] : m.monitors.slice(0, 2)) pushOverhang(mon);
    if (all && selectedMonitor && m.room.showShelf) push(buildForMonitor(selectedMonitor).shelf());
  }

  if (view === 'top') {
    for (const mon of m.monitors.slice(0, all ? 4 : 2)) {
      push(buildForMonitor(mon).wall(mon.id !== selectedId));
    }
    if (selectedMonitor && selectedMonitor.facingError !== null && Math.abs(selectedMonitor.facingError) > 0.05) {
      push({
        id: `${selectedMonitor.id}-facing-error`,
        label: `#${selectedMonitor.index} facing Δ`,
        a: selectedMonitor.box.frontCenter,
        b: [m.room.eye[0], m.room.eye[1], selectedMonitor.box.frontCenter[2]],
        value: Math.abs(selectedMonitor.facingError),
        unit: 'degrees',
        highlighted: !!impact?.rotation,
      });
    }
    if (all && primaryPair) pushProjectedGap(primaryPair, 'top');
  }

  if (view === 'side') {
    if (selectedMonitor) {
      const s = buildForMonitor(selectedMonitor);
      push(s.wall());
      push(s.desk());
      if (m.room.showShelf && ((s.n.shelf.overFootprint && s.n.shelf.clearance < 100) || all)) push(s.shelf());
    }
    if (all && primaryPair) pushProjectedGap(primaryPair, 'side');
  }

  if (all && primaryPair) {
    const physical = primaryPair.physical;
    const projected = primaryPair.projected[view];
    if (Math.abs(physical.distance - projected.distance) > 0.05 || physical.status !== projected.status) {
      pushPhysicalGap(primaryPair);
    }
  }

  return list.slice(0, all ? 7 : view === 'side' ? 3 : 4);
}
