/** Analytical inverse kinematics and reach envelope solver for generic articulated monitor arms.
 * Units: physical millimeters internally; X right, Y forward from wall, Z up from floor.
 */
import type { Vec3 } from './measurements';
import { add, rotate, scale, sub } from './measurements';
import type { ArmItem, MonitorPose, RoomSettings } from './types';

export interface ArmJointAnglesDeg {
  baseYaw: number;
  elbowYaw: number;
  elevation: number;
  headYaw: number;
  headPitch: number;
  vesaRoll: number;
}

export interface ArmSolution {
  armId: string;
  anchor: Vec3;
  basePivot: Vec3;
  elbow: Vec3;
  wrist: Vec3;
  vesaTarget: Vec3;
  vesaActual: Vec3;
  anglesDeg: ArmJointAnglesDeg;
  reachMm: number;
  maxReachMm: number;
  minReachMm: number;
  reachable: boolean;
  positionErrorMm: number;
  warnings: string[];
}

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function normalizeDeg(angle: number): number {
  let a = ((angle + 180) % 360 + 360) % 360 - 180;
  if (a === -180) a = 180;
  return a;
}

/** Compute world-space anchor and base pivot (J1) in physical mm. */
export function getArmAnchorAndPivot(arm: ArmItem, room: RoomSettings): { anchor: Vec3; basePivot: Vec3 } {
  const x = arm.anchorX * 10;
  if (arm.mountType === 'desk') {
    const y = (room.wallClearance + arm.anchorDepth) * 10;
    const z = room.deskHeight * 10;
    return {
      anchor: [x, y, z],
      basePivot: [x, y, z + arm.standoff * 10],
    };
  }
  const z = arm.anchorZ * 10;
  return {
    anchor: [x, 0, z],
    basePivot: [x, arm.standoff * 10, z],
  };
}

/** Solve articulated arm pose toward an attached monitor's VESA pivot (or neutral rest pose if unattached). */
export function solveArm(arm: ArmItem, room: RoomSettings, targetPose?: MonitorPose | null): ArmSolution {
  const { anchor, basePivot } = getArmAnchorAndPivot(arm, room);
  const L1 = Math.max(10, arm.lowerLength * 10);
  const L2 = Math.max(10, arm.upperLength * 10);
  const head = Math.max(0, arm.headOffset * 10);
  const maxReachMm = L1 + L2 + head;
  const minReachMm = Math.abs(L1 - L2);
  const warnings: string[] = [];

  if (!targetPose) {
    // Neutral extended rest pose forward from anchor
    const elevDeg = clamp(15, arm.limits.elevationMin, arm.limits.elevationMax);
    const elevRad = rad(elevDeg);
    const elbow: Vec3 = [basePivot[0], basePivot[1] + L1, basePivot[2]];
    const wrist: Vec3 = [
      elbow[0],
      elbow[1] + L2 * Math.cos(elevRad),
      elbow[2] + L2 * Math.sin(elevRad),
    ];
    const vesaActual: Vec3 = [wrist[0], wrist[1] + head, wrist[2]];
    return {
      armId: arm.id,
      anchor,
      basePivot,
      elbow,
      wrist,
      vesaTarget: vesaActual,
      vesaActual,
      anglesDeg: { baseYaw: 0, elbowYaw: 0, elevation: elevDeg, headYaw: 0, headPitch: 0, vesaRoll: 0 },
      reachMm: Math.hypot(...sub(vesaActual, basePivot)),
      maxReachMm,
      minReachMm,
      reachable: true,
      positionErrorMm: 0,
      warnings,
    };
  }

  const vesaTarget: Vec3 = [targetPose.x * 10, targetPose.depth * 10, targetPose.height * 10];
  // Monitor's front normal in physical mm space is rotate([0, 1, 0], pose); wrist sits `head` mm behind VESA face.
  const monitorNormal = rotate([0, 1, 0], {
    yaw: rad(targetPose.yaw),
    pitch: rad(targetPose.pitch),
    roll: rad(targetPose.roll),
  });
  const wristTarget = sub(vesaTarget, scale(monitorNormal, head));

  const delta = sub(wristTarget, basePivot);
  const reachMm = Math.hypot(...sub(vesaTarget, basePivot));

  // 1. Solve elevation angle (J3) from vertical delta
  const sinElevRaw = delta[2] / L2;
  const sinElevClamped = clamp(sinElevRaw, -1, 1);
  const rawElevDeg = deg(Math.asin(sinElevClamped));
  const elevation = clamp(rawElevDeg, arm.limits.elevationMin, arm.limits.elevationMax);
  if (Math.abs(sinElevRaw) > 1 + 1e-4) {
    warnings.push(`${arm.name}: target height exceeds upper link (L2) vertical reach.`);
  } else if (Math.abs(rawElevDeg - elevation) > 0.25) {
    warnings.push(`${arm.name}: elevation (${rawElevDeg.toFixed(1)}°) exceeds limit [${arm.limits.elevationMin}°, ${arm.limits.elevationMax}°].`);
  }

  const L2Horiz = Math.max(1, L2 * Math.cos(rad(elevation)));

  // 2. Solve 2-link planar IK in horizontal XY plane (X right, Y forward from wall)
  const dx = delta[0];
  const dy = delta[1];
  const distHoriz = Math.hypot(dx, dy);
  const maxHoriz = L1 + L2Horiz;
  const minHoriz = Math.abs(L1 - L2Horiz);

  if (distHoriz > maxHoriz + 1) {
    warnings.push(`${arm.name}: target is ${((distHoriz - maxHoriz) / 10).toFixed(1)} cm beyond horizontal reach.`);
  } else if (distHoriz < minHoriz - 1) {
    warnings.push(`${arm.name}: target is closer than minimum folded span (${(minHoriz / 10).toFixed(1)} cm).`);
  }

  const r = clamp(distHoriz, Math.max(1, minHoriz), maxHoriz);
  // Target azimuth relative to +Y (forward from wall): 0° = straight forward, +90° = right (+X), -90° = left (-X)
  const phi = Math.atan2(dx, dy);
  const cosAlpha = clamp((L1 * L1 + r * r - L2Horiz * L2Horiz) / (2 * L1 * r), -1, 1);
  const alpha = Math.acos(cosAlpha);
  const cosBeta = clamp((L1 * L1 + L2Horiz * L2Horiz - r * r) / (2 * L1 * L2Horiz), -1, 1);
  const elbowBend = Math.PI - Math.acos(cosBeta);

  // Deterministically solve the user-selected elbow branch ('right' = +1, 'left' = -1)
  // so dragging monitors or anchors never causes abrupt IK branch flipping or jitter.
  const sign = (arm.elbowBend ?? 'right') === 'right' ? 1 : -1;
  const rawBase = normalizeDeg(deg(phi + sign * alpha));
  const rawElbow = normalizeDeg(deg(-sign * elbowBend));
  const baseYaw = clamp(rawBase, arm.limits.baseYawMin, arm.limits.baseYawMax);
  const elbowYaw = clamp(rawElbow, arm.limits.elbowYawMin, arm.limits.elbowYawMax);
  const elbowPt: Vec3 = [
    basePivot[0] + L1 * Math.sin(rad(baseYaw)),
    basePivot[1] + L1 * Math.cos(rad(baseYaw)),
    basePivot[2],
  ];
  const totalYaw = rad(baseYaw + elbowYaw);
  const wristPt: Vec3 = [
    elbowPt[0] + L2Horiz * Math.sin(totalYaw),
    elbowPt[1] + L2Horiz * Math.cos(totalYaw),
    elbowPt[2] + L2 * Math.sin(rad(elevation)),
  ];
  const best = { rawBase, rawElbow, baseYaw, elbowYaw, elbowPt, wristPt };

  if (Math.abs(best.rawBase - best.baseYaw) > 0.5) {
    warnings.push(`${arm.name}: base swivel hits limit [${arm.limits.baseYawMin}°, ${arm.limits.baseYawMax}°].`);
  }
  if (Math.abs(best.rawElbow - best.elbowYaw) > 0.5) {
    warnings.push(`${arm.name}: elbow swivel hits limit [${arm.limits.elbowYawMin}°, ${arm.limits.elbowYawMax}°].`);
  }
  if (best.elbowPt[1] < 10) {
    warnings.push(`${arm.name}: elbow joint interferes with the wall plane.`);
  }

  // 3. Head orientation relative to distal arm yaw
  const distalYaw = normalizeDeg(best.baseYaw + best.elbowYaw);
  const rawHeadYaw = normalizeDeg(targetPose.yaw - distalYaw);
  const headYaw = clamp(rawHeadYaw, arm.limits.headYawMin, arm.limits.headYawMax);
  const headPitch = clamp(targetPose.pitch, arm.limits.headPitchMin, arm.limits.headPitchMax);
  const vesaRoll = clamp(targetPose.roll, arm.limits.vesaRollMin, arm.limits.vesaRollMax);

  if (Math.abs(rawHeadYaw - headYaw) > 0.5) {
    warnings.push(`${arm.name}: head swivel exceeds limit [${arm.limits.headYawMin}°, ${arm.limits.headYawMax}°].`);
  }
  if (Math.abs(targetPose.pitch - headPitch) > 0.5) {
    warnings.push(`${arm.name}: head tilt exceeds limit [${arm.limits.headPitchMin}°, ${arm.limits.headPitchMax}°].`);
  }
  if (Math.abs(targetPose.roll - vesaRoll) > 0.5) {
    warnings.push(`${arm.name}: VESA roll exceeds limit [${arm.limits.vesaRollMin}°, ${arm.limits.vesaRollMax}°].`);
  }

  const vesaActual = add(best.wristPt, scale(monitorNormal, head));
  const positionErrorMm = Math.hypot(...sub(vesaActual, vesaTarget));
  const reachable = positionErrorMm <= 5 && warnings.length === 0;

  return {
    armId: arm.id,
    anchor,
    basePivot,
    elbow: best.elbowPt,
    wrist: best.wristPt,
    vesaTarget,
    vesaActual,
    anglesDeg: {
      baseYaw: Number(best.baseYaw.toFixed(1)),
      elbowYaw: Number(best.elbowYaw.toFixed(1)),
      elevation: Number(elevation.toFixed(1)),
      headYaw: Number(headYaw.toFixed(1)),
      headPitch: Number(headPitch.toFixed(1)),
      vesaRoll: Number(vesaRoll.toFixed(1)),
    },
    reachMm,
    maxReachMm,
    minReachMm,
    reachable,
    positionErrorMm,
    warnings,
  };
}
