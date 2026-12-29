import { describe, expect, it } from 'vitest';
import {
  boxClearance,
  closestSegments,
  measureSetup,
  monitorBox,
  projectedClearance,
} from '../src/core/measurements';
import type { MeasurementRoom, PhysicalMonitor } from '../src/core/measurements';
import { analyzeProject } from '../src/core/editorMeasurements';
import { makeDefaultProject } from '../src/core/presets';

const room: MeasurementRoom = {
  deskWidth: 1600,
  deskDepth: 750,
  deskHeight: 740,
  wallClearance: 20,
  showShelf: true,
  shelfUnderside: 1750,
  shelfWidth: 1600,
  shelfDepth: 280,
  wallWidth: 2600,
  wallHeight: 2400,
  eye: [800, 850, 1220],
};

function makePhysicalMonitor(id: string, x: number, y: number, z: number, yaw = 0): PhysicalMonitor {
  return {
    id,
    name: id,
    width: 600,
    height: 350,
    thickness: 40,
    vesaLeft: 300,
    vesaTop: 175,
    vesa: [x, y, z],
    yaw,
    pitch: 0,
    roll: 0,
  };
}

describe('physical 3D measurements engine', () => {
  it('computes exact closest points between skew 3D segments', () => {
    const [p, q] = closestSegments([0, 0, 0], [100, 0, 0], [50, 20, -50], [50, 20, 50]);
    expect(p).toEqual([50, 0, 0]);
    expect(q).toEqual([50, 20, 0]);
  });

  it('distinguishes separated, touching, and intersecting 3D monitor boxes', () => {
    const a = monitorBox(makePhysicalMonitor('a', 400, 200, 1100));
    const bSeparated = monitorBox(makePhysicalMonitor('b', 1020, 200, 1100));
    const bTouching = monitorBox(makePhysicalMonitor('b', 1000, 200, 1100));
    const bOverlap = monitorBox(makePhysicalMonitor('b', 950, 200, 1100));

    expect(boxClearance(a, bSeparated).status).toBe('separated');
    expect(boxClearance(a, bSeparated).distance).toBeCloseTo(20, 4);
    expect(boxClearance(a, bTouching).status).toBe('touching');
    expect(boxClearance(a, bOverlap).status).toBe('intersecting');
  });

  it('measures arbitrary N-monitor setups and generates all pairwise clearances', () => {
    const monitors = [
      makePhysicalMonitor('m1', 350, 200, 1100),
      makePhysicalMonitor('m2', 970, 200, 1100),
      makePhysicalMonitor('m3', 970, 200, 1480),
    ];
    const result = measureSetup(monitors, room);
    expect(result.monitors).toHaveLength(3);
    expect(result.pairs).toHaveLength(3); // C(3, 2) = 3 pairs
    expect(result.byId.m1.desk.clearance).toBeCloseTo(1100 - 175 - 740, 2);
    expect(result.byId.m3.shelf.clearance).toBeCloseTo(1750 - (1480 + 175), 2);
    expect(projectedClearance(result.byId.m1.box, result.byId.m2.box, 'front').distance).toBeCloseTo(20, 2);
  });

  it('analyzes a full project and flags desktop intersections and screen overlaps', () => {
    const doc = makeDefaultProject();
    const clean = analyzeProject(doc);
    expect(clean.warnings.filter(w => w.severity === 'error')).toHaveLength(0);

    // Push monitor 1 into the desktop
    const layout = doc.layouts.find(l => l.id === doc.activeLayoutId)!;
    layout.poses[doc.monitors[0].id].height = 60;
    const withCollision = analyzeProject(doc);
    expect(withCollision.warnings.some(w => w.message.includes('intersects the desktop'))).toBe(true);
  });
});
