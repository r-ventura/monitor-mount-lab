/** Generic parametric screen-pose and project document helpers.
 * Units: centimeters and degrees.
 */
import * as THREE from 'three';
import type {
  ArmItem,
  ArmJointLimits,
  LayoutPreset,
  MonitorItem,
  MonitorPose,
  ProjectDocument,
  RoomSettings,
} from './types';

export const STORAGE_KEY = 'monitor-mount-lab-project-v4';
export const round = (n: number, decimals = 2) => Number(n.toFixed(decimals));
export const deg = (radians: number) => (radians * 180) / Math.PI;
export const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** VESA is the scene pivot on the rear face. Front is +depth (positive scene Z). */
export function localCenter(spec: Pick<MonitorItem, 'width' | 'height' | 'thickness' | 'vesaLeft' | 'vesaTop'>): THREE.Vector3 {
  return new THREE.Vector3(spec.width / 2 - spec.vesaLeft, spec.vesaTop - spec.height / 2, spec.thickness / 2);
}

export function rotation(p: Pick<MonitorPose, 'yaw' | 'pitch' | 'roll'>) {
  return new THREE.Euler(rad(p.pitch), rad(p.yaw), rad(p.roll), 'YXZ');
}

export function worldPoint(local: THREE.Vector3, pose: MonitorPose) {
  return local.clone().applyEuler(rotation(pose)).add(new THREE.Vector3(pose.x, pose.height, pose.depth));
}

export function displayCenter(
  pose: MonitorPose,
  spec: Pick<MonitorItem, 'width' | 'height' | 'thickness' | 'vesaLeft' | 'vesaTop'>,
) {
  return worldPoint(localCenter(spec), pose);
}

export function fromDesiredCenter(
  centerX: number,
  centerHeight: number,
  frontDepth: number,
  roll: number,
  spec: Pick<MonitorItem, 'width' | 'height' | 'thickness' | 'vesaLeft' | 'vesaTop'>,
): MonitorPose {
  const base: MonitorPose = { x: 0, height: 0, depth: 0, yaw: 0, pitch: 0, roll };
  const offset = localCenter(spec).applyEuler(rotation(base));
  return {
    ...base,
    x: round(centerX - offset.x, 3),
    height: round(centerHeight - offset.y, 3),
    depth: round(frontDepth - spec.thickness / 2 - offset.z, 3),
  };
}

export function getCorners(
  pose: MonitorPose,
  spec: Pick<MonitorItem, 'width' | 'height' | 'thickness' | 'vesaLeft' | 'vesaTop'>,
) {
  const x0 = -spec.vesaLeft;
  const x1 = spec.width - spec.vesaLeft;
  const y0 = spec.vesaTop - spec.height;
  const y1 = spec.vesaTop;
  const points: THREE.Vector3[] = [];
  for (const x of [x0, x1]) {
    for (const y of [y0, y1]) {
      for (const depth of [0, spec.thickness]) {
        points.push(worldPoint(new THREE.Vector3(x, y, depth), pose));
      }
    }
  }
  return points;
}

export function getBounds(
  pose: MonitorPose,
  spec: Pick<MonitorItem, 'width' | 'height' | 'thickness' | 'vesaLeft' | 'vesaTop'>,
) {
  return new THREE.Box3().setFromPoints(getCorners(pose, spec));
}

export function aimAtEye(
  pose: MonitorPose,
  spec: Pick<MonitorItem, 'width' | 'height' | 'thickness' | 'vesaLeft' | 'vesaTop'>,
  eye: Pick<RoomSettings, 'eyeX' | 'eyeDepth' | 'eyeHeight'>,
): MonitorPose {
  const center = displayCenter(pose, spec);
  const dx = eye.eyeX - center.x;
  const dz = eye.eyeDepth - center.z;
  const dy = eye.eyeHeight - center.y;
  return {
    ...pose,
    yaw: round(deg(Math.atan2(dx, dz)), 1),
    pitch: round(-deg(Math.atan2(dy, Math.hypot(dx, dz))), 1),
  };
}

export function getActiveLayout(doc: ProjectDocument): LayoutPreset {
  return doc.layouts.find(l => l.id === doc.activeLayoutId) ?? doc.layouts[0];
}

export function getMonitorPose(doc: ProjectDocument, monitorId: string, layoutId?: string): MonitorPose {
  const layout = layoutId
    ? doc.layouts.find(l => l.id === layoutId) ?? getActiveLayout(doc)
    : getActiveLayout(doc);
  const existing = layout?.poses[monitorId];
  if (existing) return existing;
  const monitor = doc.monitors.find(m => m.id === monitorId);
  if (monitor) {
    return fromDesiredCenter(doc.room.deskWidth / 2, doc.room.deskHeight + 16 + monitor.height / 2, 24, 0, monitor);
  }
  return { x: doc.room.deskWidth / 2, depth: 20, height: doc.room.deskHeight + 35, yaw: 0, pitch: 0, roll: 0 };
}

export function makeUniqueId(prefix: string, existingIds: string[]): string {
  const set = new Set(existingIds);
  let i = existingIds.length + 1;
  while (set.has(`${prefix}-${i}`)) i++;
  return `${prefix}-${i}`;
}

const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function isValidPose(v: unknown): v is MonitorPose {
  if (!v || typeof v !== 'object') return false;
  const p = v as Record<string, unknown>;
  return ['x', 'depth', 'height', 'yaw', 'pitch', 'roll'].every(k => isFiniteNum(p[k]));
}

function isValidLimits(v: unknown): v is ArmJointLimits {
  if (!v || typeof v !== 'object') return false;
  const l = v as Record<string, unknown>;
  const keys: (keyof ArmJointLimits)[] = [
    'baseYawMin', 'baseYawMax', 'elbowYawMin', 'elbowYawMax',
    'elevationMin', 'elevationMax', 'headYawMin', 'headYawMax',
    'headPitchMin', 'headPitchMax', 'vesaRollMin', 'vesaRollMax',
  ];
  return keys.every(k => isFiniteNum(l[k]))
    && (l.baseYawMin as number) <= (l.baseYawMax as number)
    && (l.elbowYawMin as number) <= (l.elbowYawMax as number)
    && (l.elevationMin as number) <= (l.elevationMax as number)
    && (l.headYawMin as number) <= (l.headYawMax as number)
    && (l.headPitchMin as number) <= (l.headPitchMax as number)
    && (l.vesaRollMin as number) <= (l.vesaRollMax as number);
}

function isValidMonitor(v: unknown): v is MonitorItem {
  if (!v || typeof v !== 'object') return false;
  const m = v as Record<string, unknown>;
  return typeof m.id === 'string' && m.id.length > 0
    && typeof m.name === 'string' && m.name.length > 0
    && typeof m.color === 'string'
    && isFiniteNum(m.width) && m.width > 0
    && isFiniteNum(m.height) && m.height > 0
    && isFiniteNum(m.thickness) && m.thickness > 0
    && isFiniteNum(m.bezel) && m.bezel >= 0
    && isFiniteNum(m.vesaLeft) && m.vesaLeft >= 0 && m.vesaLeft <= m.width
    && isFiniteNum(m.vesaTop) && m.vesaTop >= 0 && m.vesaTop <= m.height;
}

function isValidArm(v: unknown): v is ArmItem {
  if (!v || typeof v !== 'object') return false;
  const a = v as Record<string, unknown>;
  return typeof a.id === 'string' && a.id.length > 0
    && typeof a.name === 'string' && a.name.length > 0
    && (a.mountType === 'wall' || a.mountType === 'desk')
    && isFiniteNum(a.anchorX)
    && isFiniteNum(a.anchorZ)
    && isFiniteNum(a.anchorDepth)
    && isFiniteNum(a.standoff) && a.standoff >= 0
    && isFiniteNum(a.lowerLength) && a.lowerLength > 0
    && isFiniteNum(a.upperLength) && a.upperLength > 0
    && isFiniteNum(a.headOffset) && a.headOffset >= 0
    && (a.elbowBend === undefined || a.elbowBend === 'left' || a.elbowBend === 'right')
    && (a.attachedMonitorId === null || typeof a.attachedMonitorId === 'string')
    && isValidLimits(a.limits);
}

function isValidRoom(v: unknown): v is RoomSettings {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  const numKeys: (keyof RoomSettings)[] = [
    'deskWidth', 'deskDepth', 'deskHeight', 'deskThickness', 'wallClearance',
    'wallWidth', 'wallHeight', 'shelfHeight', 'shelfDepth', 'shelfWidth',
    'eyeX', 'eyeDepth', 'eyeHeight',
  ];
  return typeof r.showShelf === 'boolean'
    && numKeys.every(k => isFiniteNum(r[k]))
    && (r.deskWidth as number) > 0
    && (r.deskDepth as number) > 0
    && (r.deskHeight as number) > 0;
}

export function isProjectDocument(input: unknown): input is ProjectDocument {
  if (!input || typeof input !== 'object') return false;
  const d = input as Record<string, unknown>;
  if (d.version !== 4 || typeof d.name !== 'string' || !isValidRoom(d.room)) return false;
  if (!Array.isArray(d.monitors) || !d.monitors.every(isValidMonitor)) return false;
  if (!Array.isArray(d.arms) || !d.arms.every(isValidArm)) return false;
  if (!Array.isArray(d.layouts) || d.layouts.length === 0) return false;
  if (typeof d.activeLayoutId !== 'string') return false;

  const monitorIds = new Set(d.monitors.map(m => m.id));
  for (const layout of d.layouts) {
    if (!layout || typeof layout !== 'object') return false;
    const l = layout as Record<string, unknown>;
    if (typeof l.id !== 'string' || typeof l.name !== 'string' || !l.poses || typeof l.poses !== 'object') return false;
    const poses = l.poses as Record<string, unknown>;
    for (const id of monitorIds) {
      if (!isValidPose(poses[id])) return false;
    }
  }
  return d.layouts.some(l => (l as LayoutPreset).id === d.activeLayoutId);
}

export function parseProjectDocument(input: unknown): ProjectDocument | null {
  if (!isProjectDocument(input)) return null;
  const cloned = structuredClone(input);
  cloned.arms = cloned.arms.map(a => ({ ...a, elbowBend: a.elbowBend ?? 'right' }));
  return cloned;
}

export function serializeProjectDocument(doc: ProjectDocument): string {
  return JSON.stringify(doc, null, 2);
}
