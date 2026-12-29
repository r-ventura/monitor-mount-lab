import { describe, expect, it } from 'vitest';
import {
  aimAtEye,
  displayCenter,
  fromDesiredCenter,
  getMonitorPose,
  isProjectDocument,
  makeUniqueId,
  parseProjectDocument,
  serializeProjectDocument,
} from '../src/core/editor';
import {
  ARM_PRESETS,
  MONITOR_PRESETS,
  STARTER_TEMPLATES,
  createArmFromPreset,
  createMonitorFromPreset,
  makeDefaultProject,
} from '../src/core/presets';

describe('generic parametric project model', () => {
  it('builds valid default and starter template projects', () => {
    const def = makeDefaultProject();
    expect(isProjectDocument(def)).toBe(true);
    expect(def.monitors.length).toBeGreaterThanOrEqual(2);
    expect(def.arms.length).toBeGreaterThanOrEqual(2);
    expect(def.layouts.length).toBeGreaterThanOrEqual(3);

    for (const template of STARTER_TEMPLATES) {
      const doc = template.build();
      expect(isProjectDocument(doc)).toBe(true);
      expect(doc.layouts.some(l => l.id === doc.activeLayoutId)).toBe(true);
    }
  });

  it('round-trips ProjectDocument through JSON serialization and rejects malformed payloads', () => {
    const doc = makeDefaultProject();
    const raw = serializeProjectDocument(doc);
    const parsed = parseProjectDocument(JSON.parse(raw));
    expect(parsed).toEqual(doc);

    expect(parseProjectDocument(null)).toBeNull();
    expect(parseProjectDocument({ version: 3 })).toBeNull();
    expect(parseProjectDocument({ ...doc, monitors: [{ ...doc.monitors[0], width: -10 }] })).toBeNull();
    expect(parseProjectDocument({ ...doc, activeLayoutId: 'missing-layout' })).toBeNull();
  });

  it('computes exact VESA-to-display-center transforms for landscape and portrait rolls', () => {
    const mon = createMonitorFromPreset('27-qhd', 'm1', 'Test 27"', 0);
    mon.vesaLeft = 28;
    mon.vesaTop = 15;

    const landscape = fromDesiredCenter(80, 110, 24, 0, mon);
    const centerL = displayCenter(landscape, mon);
    expect(centerL.x).toBeCloseTo(80, 2);
    expect(centerL.y).toBeCloseTo(110, 2);
    expect(centerL.z).toBeCloseTo(24 - mon.thickness / 2, 2);

    const portrait = fromDesiredCenter(40, 115, 25, -90, mon);
    const centerP = displayCenter(portrait, mon);
    expect(centerP.x).toBeCloseTo(40, 2);
    expect(centerP.y).toBeCloseTo(115, 2);
    expect(centerP.z).toBeCloseTo(25 - mon.thickness / 2, 2);
  });

  it('aims a monitor toward the configured viewer eye reference', () => {
    const mon = createMonitorFromPreset('24-fhd', 'm1', 'Side 24"', 1);
    const pose = fromDesiredCenter(40, 110, 24, 0, mon);
    const aimed = aimAtEye(pose, mon, { eyeX: 80, eyeDepth: 85, eyeHeight: 122 });
    expect(aimed.yaw).toBeGreaterThan(20);
    expect(aimed.pitch).toBeLessThan(0);
  });

  it('creates arbitrary monitors, arms, and unique IDs from presets', () => {
    expect(MONITOR_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(ARM_PRESETS.length).toBeGreaterThanOrEqual(4);
    const id = makeUniqueId('mon', ['mon-1', 'mon-2', 'mon-3']);
    expect(id).toBe('mon-4');

    const arm = createArmFromPreset('desk-clamp-gas', 'arm-9', 'Desk Clamp', 80, 74, 'mon-1');
    expect(arm.mountType).toBe('desk');
    expect(arm.lowerLength).toBeGreaterThan(0);
    expect(arm.upperLength).toBeGreaterThan(0);
  });

  it('falls back safely when reading pose for a newly added monitor', () => {
    const doc = makeDefaultProject();
    const pose = getMonitorPose(doc, 'nonexistent-id');
    expect(Number.isFinite(pose.x)).toBe(true);
    expect(Number.isFinite(pose.height)).toBe(true);
  });
});
