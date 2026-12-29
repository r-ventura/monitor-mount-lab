/** Adapter between cm/degree ProjectDocument and mm/radian physical measurements & arm solver. */
import { getMonitorPose } from './editor';
import { measureSetup } from './measurements';
import type { MeasurementRoom, PhysicalMonitor, SetupMeasurements } from './measurements';
import { solveArm } from './armSolver';
import type { ArmSolution } from './armSolver';
import type { ProjectDocument, RoomSettings, WorkspaceWarning } from './types';

export function measurementRoomFromProject(r: RoomSettings): MeasurementRoom {
  return {
    deskWidth: r.deskWidth * 10,
    deskDepth: r.deskDepth * 10,
    deskHeight: r.deskHeight * 10,
    wallClearance: r.wallClearance * 10,
    showShelf: r.showShelf,
    shelfUnderside: r.shelfHeight * 10,
    shelfWidth: Math.max(r.shelfWidth, r.deskWidth) * 10,
    shelfDepth: r.shelfDepth * 10,
    wallWidth: Math.max(r.wallWidth, r.deskWidth + 40) * 10,
    wallHeight: r.wallHeight * 10,
    eye: [r.eyeX * 10, r.eyeDepth * 10, r.eyeHeight * 10],
  };
}

export interface ProjectAnalysis {
  measurements: SetupMeasurements;
  armSolutions: Record<string, ArmSolution>;
  warnings: WorkspaceWarning[];
}

export function analyzeProject(doc: ProjectDocument, layoutId?: string): ProjectAnalysis {
  const room = measurementRoomFromProject(doc.room);
  const physicalMonitors: PhysicalMonitor[] = doc.monitors.map(m => {
    const p = getMonitorPose(doc, m.id, layoutId);
    return {
      id: m.id,
      name: m.name,
      width: m.width * 10,
      height: m.height * 10,
      thickness: m.thickness * 10,
      vesaLeft: m.vesaLeft * 10,
      vesaTop: m.vesaTop * 10,
      vesa: [p.x * 10, p.depth * 10, p.height * 10],
      yaw: (p.yaw * Math.PI) / 180,
      pitch: (p.pitch * Math.PI) / 180,
      roll: (p.roll * Math.PI) / 180,
    };
  });

  const measurements = measureSetup(physicalMonitors, room);
  const warnings: WorkspaceWarning[] = [];

  for (const m of measurements.monitors) {
    if (m.wall.bodyNearest < -0.5) {
      warnings.push({
        severity: 'error',
        source: 'monitor',
        targetId: m.id,
        message: `${m.name} intersects the wall plane.`,
      });
    }
    if (m.desk.overFootprint && m.desk.clearance < -0.5) {
      warnings.push({
        severity: 'error',
        source: 'monitor',
        targetId: m.id,
        message: `${m.name} intersects the desktop.`,
      });
    }
    if (room.showShelf && m.shelf.overFootprint && m.shelf.clearance < -0.5) {
      warnings.push({
        severity: 'error',
        source: 'monitor',
        targetId: m.id,
        message: `${m.name} intersects the overhead shelf.`,
      });
    }
    if (m.overhang.left > 5 || m.overhang.right > 5) {
      warnings.push({
        severity: 'warning',
        source: 'monitor',
        targetId: m.id,
        message: `${m.name} extends beyond the desk width.`,
      });
    }
  }

  for (const pair of measurements.pairs) {
    if (pair.physical.status === 'intersecting') {
      warnings.push({
        severity: 'error',
        source: 'monitor',
        message: `${pair.aName} and ${pair.bName} overlap physically.`,
      });
    }
  }

  const armSolutions: Record<string, ArmSolution> = {};
  for (const arm of doc.arms) {
    const targetPose =
      arm.attachedMonitorId && doc.monitors.some(m => m.id === arm.attachedMonitorId)
        ? getMonitorPose(doc, arm.attachedMonitorId, layoutId)
        : null;
    const solution = solveArm(arm, doc.room, targetPose);
    armSolutions[arm.id] = solution;
    for (const msg of solution.warnings) {
      warnings.push({
        severity: solution.reachable ? 'warning' : 'error',
        source: 'arm',
        targetId: arm.id,
        message: msg,
      });
    }
  }

  return { measurements, armSolutions, warnings };
}
