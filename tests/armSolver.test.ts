import { describe, expect, it } from 'vitest';
import { getArmAnchorAndPivot, solveArm } from '../src/core/armSolver';
import { DEFAULT_ROOM, createArmFromPreset, makeDefaultProject } from '../src/core/presets';
import { getMonitorPose } from '../src/core/editor';
import { forwardKinematics, offsetPose } from '../src/core/armKinematics';

describe('generic articulated arm solver', () => {
  it('computes distinct anchor and base pivot positions for wall mounts vs desk clamps', () => {
    const wallArm = createArmFromPreset('wall-gas-std', 'a1', 'Wall Arm', 80, 110, null);
    const wallRef = getArmAnchorAndPivot(wallArm, DEFAULT_ROOM);
    expect(wallRef.anchor).toEqual([800, 0, 1100]);
    expect(wallRef.basePivot).toEqual([800, wallArm.standoff * 10, 1100]);

    const deskArm = createArmFromPreset('desk-clamp-gas', 'a2', 'Desk Arm', 80, 74, null);
    const deskRef = getArmAnchorAndPivot(deskArm, DEFAULT_ROOM);
    expect(deskRef.anchor[2]).toBe(DEFAULT_ROOM.deskHeight * 10);
    expect(deskRef.basePivot[2]).toBe((DEFAULT_ROOM.deskHeight + deskArm.standoff) * 10);
  });

  it('reaches all default project monitor poses within tolerance', () => {
    const doc = makeDefaultProject();
    for (const arm of doc.arms) {
      const pose = arm.attachedMonitorId ? getMonitorPose(doc, arm.attachedMonitorId) : null;
      const sol = solveArm(arm, doc.room, pose);
      expect(sol.reachable).toBe(true);
      expect(sol.positionErrorMm).toBeLessThan(2);
      expect(sol.warnings).toHaveLength(0);
    }
  });

  it('detects out-of-reach targets and joint-limit violations', () => {
    const wallArm = createArmFromPreset('wall-compact', 'a1', 'Compact Arm', 80, 110, 'm1');
    const farPose = { x: 155, depth: 75, height: 155, yaw: 0, pitch: 0, roll: 0 };
    const sol = solveArm(wallArm, DEFAULT_ROOM, farPose);
    expect(sol.reachable).toBe(false);
    expect(sol.warnings.length).toBeGreaterThan(0);
    expect(sol.positionErrorMm).toBeGreaterThan(10);
  });

  it('returns a clean neutral rest pose when unattached', () => {
    const arm = createArmFromPreset('wall-gas-std', 'a1', 'Free Arm', 80, 110, null);
    const sol = solveArm(arm, DEFAULT_ROOM, null);
    expect(sol.reachable).toBe(true);
    expect(sol.positionErrorMm).toBe(0);
    expect(sol.warnings).toHaveLength(0);
  });

  it('never flips elbow branch during continuous monitor drags and respects explicit elbowBend', () => {
    const leftArm = createArmFromPreset('wall-gas-std', 'a1', 'Left', 80, 108, 'm1', 'left');
    const rightArm = createArmFromPreset('wall-gas-std', 'a2', 'Right', 80, 108, 'm1', 'right');

    for (let x = 75; x <= 85; x += 0.5) {
      const pose = { x, depth: 34, height: 108, yaw: 0, pitch: 0, roll: 0 };
      const solL = solveArm(leftArm, DEFAULT_ROOM, pose);
      const solR = solveArm(rightArm, DEFAULT_ROOM, pose);
      // Elbow stays strictly on its configured side with zero jitter or branch switching
      expect(solL.elbow[0]).toBeLessThan(solL.basePivot[0]);
      expect(solR.elbow[0]).toBeGreaterThan(solR.basePivot[0]);
    }
  });

  it('preserves manufacturer-independent forward kinematics math', () => {
    const fk = forwardKinematics(
      {
        joints: [
          { id: 'j1', parent: null, origin: offsetPose([0, 45, 0]), axis: [0, 0, -1], limits: { min: -Math.PI, max: Math.PI, status: 'provisional' } },
          { id: 'j2', parent: 'j1', origin: offsetPose([0, 240, 0]), axis: [0, 0, -1], limits: { min: -Math.PI, max: Math.PI, status: 'provisional' } },
        ],
        endpoint: { parent: 'j2', offset: offsetPose([0, 280, 0]) },
      },
      { j1: 0, j2: 0 },
    );
    expect(fk.vesa.position[1]).toBeCloseTo(45 + 240 + 280, 5);
  });
});
