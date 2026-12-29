/** Core parametric data model for Monitor Mount Lab.
 * Editor coordinates use centimeters and degrees:
 *   x: right from desk left edge
 *   depth: forward from wall plane (Y in physical mm)
 *   height: up from floor (Z in physical mm)
 */

export type AxisField = 'x' | 'depth' | 'height' | 'yaw' | 'pitch' | 'roll';
export type MonitorPose = Record<AxisField, number>;

export interface MonitorItem {
  id: string;
  name: string;
  color: string;
  width: number;
  height: number;
  thickness: number;
  bezel: number;
  vesaLeft: number;
  vesaTop: number;
}

export type ArmMountType = 'wall' | 'desk';
export type ElbowBend = 'left' | 'right';

export interface ArmJointLimits {
  baseYawMin: number;
  baseYawMax: number;
  elbowYawMin: number;
  elbowYawMax: number;
  elevationMin: number;
  elevationMax: number;
  headYawMin: number;
  headYawMax: number;
  headPitchMin: number;
  headPitchMax: number;
  vesaRollMin: number;
  vesaRollMax: number;
}

export interface ArmItem {
  id: string;
  name: string;
  mountType: ArmMountType;
  /** Horizontal anchor position from desk left edge (cm). */
  anchorX: number;
  /** Vertical anchor position from floor (cm). Used for wall mounts. */
  anchorZ: number;
  /** Depth offset from rear desk edge for desk clamps (cm). */
  anchorDepth: number;
  /** Wall standoff (forward from wall) or desk post height (up from desktop) in cm. */
  standoff: number;
  /** Lower articulated link length (L1) in cm. */
  lowerLength: number;
  /** Upper gas/articulated link length (L2) in cm. */
  upperLength: number;
  /** Distal head-to-VESA-face offset in cm. */
  headOffset: number;
  /** Deterministic elbow folding side ('left' = -X, 'right' = +X) to prevent IK branch flips. */
  elbowBend: ElbowBend;
  limits: ArmJointLimits;
  attachedMonitorId: string | null;
}

export interface RoomSettings {
  deskWidth: number;
  deskDepth: number;
  deskHeight: number;
  deskThickness: number;
  wallClearance: number;
  wallWidth: number;
  wallHeight: number;
  showShelf: boolean;
  shelfHeight: number;
  shelfDepth: number;
  shelfWidth: number;
  eyeX: number;
  eyeDepth: number;
  eyeHeight: number;
}

export interface LayoutPreset {
  id: string;
  name: string;
  poses: Record<string, MonitorPose>;
}

export interface ProjectDocument {
  version: 4;
  name: string;
  room: RoomSettings;
  monitors: MonitorItem[];
  arms: ArmItem[];
  layouts: LayoutPreset[];
  activeLayoutId: string;
}

export interface WorkspaceWarning {
  severity: 'warning' | 'error';
  source: 'monitor' | 'arm' | 'room';
  targetId?: string;
  message: string;
}
