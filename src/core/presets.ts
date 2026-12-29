import type { ArmItem, ArmJointLimits, MonitorItem, ProjectDocument, RoomSettings } from './types';
import { fromDesiredCenter } from './editor';

export interface MonitorPreset {
  id: string;
  label: string;
  description: string;
  width: number;
  height: number;
  thickness: number;
  bezel: number;
}

export const MONITOR_PALETTE = [
  '#d4d4d4',
  '#9e9e9e',
  '#6e6e6e',
  '#b5b5b5',
  '#808080',
  '#4d4d4d',
] as const;

export const MONITOR_PRESETS: MonitorPreset[] = [
  { id: '24-fhd', label: '24" 16:9', description: 'Standard 24-inch display', width: 54.0, height: 32.2, thickness: 4.2, bezel: 0.7 },
  { id: '27-qhd', label: '27" 16:9', description: 'Standard 27-inch display', width: 61.3, height: 36.5, thickness: 4.5, bezel: 0.7 },
  { id: '32-4k', label: '32" 16:9', description: 'Large 32-inch display', width: 71.5, height: 42.4, thickness: 5.0, bezel: 0.8 },
  { id: '34-uw', label: '34" Ultrawide', description: '34-inch 21:9 ultrawide', width: 81.4, height: 36.6, thickness: 5.5, bezel: 0.8 },
  { id: '49-suw', label: '49" Super-UW', description: '49-inch 32:9 super-ultrawide', width: 119.8, height: 37.2, thickness: 6.5, bezel: 0.9 },
];

export interface ArmPreset {
  id: string;
  label: string;
  description: string;
  mountType: 'wall' | 'desk';
  standoff: number;
  lowerLength: number;
  upperLength: number;
  headOffset: number;
  limits: ArmJointLimits;
}

export const DEFAULT_WALL_LIMITS: ArmJointLimits = {
  baseYawMin: -85,
  baseYawMax: 85,
  elbowYawMin: -170,
  elbowYawMax: 170,
  elevationMin: -40,
  elevationMax: 65,
  headYawMin: -135,
  headYawMax: 135,
  headPitchMin: -45,
  headPitchMax: 45,
  vesaRollMin: -180,
  vesaRollMax: 180,
};

export const DEFAULT_DESK_LIMITS: ArmJointLimits = {
  baseYawMin: -180,
  baseYawMax: 180,
  elbowYawMin: -170,
  elbowYawMax: 170,
  elevationMin: -35,
  elevationMax: 65,
  headYawMin: -135,
  headYawMax: 135,
  headPitchMin: -45,
  headPitchMax: 45,
  vesaRollMin: -180,
  vesaRollMax: 180,
};

export const ARM_PRESETS: ArmPreset[] = [
  {
    id: 'wall-gas-std',
    label: 'Standard Wall Gas Arm',
    description: 'Two-stage articulated wall mount (52 cm arm span)',
    mountType: 'wall',
    standoff: 4.5,
    lowerLength: 24,
    upperLength: 28,
    headOffset: 4.5,
    limits: { ...DEFAULT_WALL_LIMITS },
  },
  {
    id: 'wall-gas-long',
    label: 'Long-Reach Wall Arm',
    description: 'Extended wall mount for deep desks (64 cm arm span)',
    mountType: 'wall',
    standoff: 5.0,
    lowerLength: 30,
    upperLength: 34,
    headOffset: 5.0,
    limits: { ...DEFAULT_WALL_LIMITS },
  },
  {
    id: 'desk-clamp-gas',
    label: 'Desk Clamp Gas Arm',
    description: 'Rear-edge desk clamp with gas spring (52 cm arm span)',
    mountType: 'desk',
    standoff: 18,
    lowerLength: 24,
    upperLength: 28,
    headOffset: 4.5,
    limits: { ...DEFAULT_DESK_LIMITS },
  },
  {
    id: 'wall-compact',
    label: 'Compact Wall Arm',
    description: 'Low-profile wall arm for tight spaces (38 cm arm span)',
    mountType: 'wall',
    standoff: 4.0,
    lowerLength: 18,
    upperLength: 20,
    headOffset: 4.0,
    limits: { ...DEFAULT_WALL_LIMITS },
  },
];

export const DEFAULT_ROOM: RoomSettings = {
  deskWidth: 160,
  deskDepth: 75,
  deskHeight: 74,
  deskThickness: 2.5,
  wallClearance: 2,
  wallWidth: 260,
  wallHeight: 240,
  showShelf: false,
  shelfHeight: 175,
  shelfDepth: 28,
  shelfWidth: 160,
  eyeX: 80,
  eyeDepth: 85,
  eyeHeight: 122,
};

export function createMonitorFromPreset(presetId: string, id: string, name: string, colorIndex = 0): MonitorItem {
  const preset = MONITOR_PRESETS.find(p => p.id === presetId) ?? MONITOR_PRESETS[1];
  return {
    id,
    name,
    color: MONITOR_PALETTE[colorIndex % MONITOR_PALETTE.length],
    width: preset.width,
    height: preset.height,
    thickness: preset.thickness,
    bezel: preset.bezel,
    vesaLeft: Number((preset.width / 2).toFixed(2)),
    vesaTop: Number((preset.height / 2).toFixed(2)),
  };
}

export function createArmFromPreset(
  presetId: string,
  id: string,
  name: string,
  anchorX: number,
  anchorZ: number,
  attachedMonitorId: string | null = null,
  elbowBend: 'left' | 'right' = 'right',
): ArmItem {
  const preset = ARM_PRESETS.find(p => p.id === presetId) ?? ARM_PRESETS[0];
  return {
    id,
    name,
    mountType: preset.mountType,
    anchorX,
    anchorZ,
    anchorDepth: preset.mountType === 'desk' ? 4 : 0,
    standoff: preset.standoff,
    lowerLength: preset.lowerLength,
    upperLength: preset.upperLength,
    headOffset: preset.headOffset,
    elbowBend,
    limits: { ...preset.limits },
    attachedMonitorId,
  };
}

export type StarterTemplateId = 'dual-horizontal' | 'main-vertical-side' | 'stacked' | 'ultrawide-side';

export interface StarterTemplate {
  id: StarterTemplateId;
  name: string;
  description: string;
  build: () => ProjectDocument;
}

function buildDualHorizontal(): ProjectDocument {
  const room = { ...DEFAULT_ROOM };
  const m1 = createMonitorFromPreset('27-qhd', 'mon-1', 'Main 27"', 0);
  const m2 = createMonitorFromPreset('27-qhd', 'mon-2', 'Side 27"', 1);
  const mid = room.deskWidth / 2;
  const bottom = room.deskHeight + 16;
  const faceDepth = 27;

  const dualPoses = {
    [m1.id]: { ...fromDesiredCenter(mid - m1.width / 2 - 0.5, bottom + m1.height / 2, faceDepth, 0, m1), yaw: 8 },
    [m2.id]: { ...fromDesiredCenter(mid + m2.width / 2 + 0.5, bottom + m2.height / 2, faceDepth, 0, m2), yaw: -8 },
  };
  const verticalSidePoses = {
    [m1.id]: fromDesiredCenter(mid + 6, bottom + m1.height / 2, faceDepth, 0, m1),
    [m2.id]: { ...fromDesiredCenter(mid + 6 - m1.width / 2 - m2.height / 2 - 1, bottom + m2.width / 2 - 4, faceDepth + 3, -90, m2), yaw: 14 },
  };
  const stackedPoses = {
    [m1.id]: fromDesiredCenter(mid, bottom + m1.height / 2 - 2, faceDepth, 0, m1),
    [m2.id]: { ...fromDesiredCenter(mid, bottom + m1.height + m2.height / 2 - 1, faceDepth + 1, 0, m2), pitch: 10 },
  };

  return {
    version: 4,
    name: 'Dual Horizontal Studio',
    room,
    monitors: [m1, m2],
    arms: [
      createArmFromPreset('wall-gas-std', 'arm-1', 'Left Arm', mid - 34, 108, m1.id, 'left'),
      createArmFromPreset('wall-gas-std', 'arm-2', 'Right Arm', mid + 34, 108, m2.id, 'right'),
    ],
    layouts: [
      { id: 'dual-horizontal', name: 'Dual Horizontal', poses: dualPoses },
      { id: 'main-vertical', name: 'Main + Vertical Side', poses: verticalSidePoses },
      { id: 'stacked', name: 'Stacked', poses: stackedPoses },
    ],
    activeLayoutId: 'dual-horizontal',
  };
}

function buildMainVerticalSide(): ProjectDocument {
  const room = { ...DEFAULT_ROOM };
  const m1 = createMonitorFromPreset('27-qhd', 'mon-1', 'Main 27"', 0);
  const m2 = createMonitorFromPreset('24-fhd', 'mon-2', 'Vertical 24"', 1);
  const mid = room.deskWidth / 2;
  const bottom = room.deskHeight + 16;
  const faceDepth = 24;

  return {
    version: 4,
    name: 'Main + Vertical Side',
    room,
    monitors: [m1, m2],
    arms: [
      createArmFromPreset('desk-clamp-gas', 'arm-1', 'Main Desk Arm', mid + 10, room.deskHeight, m1.id),
      createArmFromPreset('desk-clamp-gas', 'arm-2', 'Side Desk Arm', mid - 46, room.deskHeight, m2.id),
    ],
    layouts: [
      {
        id: 'main-vertical',
        name: 'Main + Vertical Side',
        poses: {
          [m1.id]: fromDesiredCenter(mid + 6, bottom + m1.height / 2, faceDepth, 0, m1),
          [m2.id]: { ...fromDesiredCenter(mid + 6 - m1.width / 2 - m2.height / 2 - 1, bottom + m2.width / 2 - 4, faceDepth + 3, -90, m2), yaw: 14 },
        },
      },
      {
        id: 'dual-horizontal',
        name: 'Dual Horizontal',
        poses: {
          [m1.id]: { ...fromDesiredCenter(mid - 28, bottom + m1.height / 2, faceDepth, 0, m1), yaw: 6 },
          [m2.id]: { ...fromDesiredCenter(mid + 31, bottom + m2.height / 2, faceDepth, 0, m2), yaw: -8 },
        },
      },
    ],
    activeLayoutId: 'main-vertical',
  };
}

function buildStacked(): ProjectDocument {
  const room = { ...DEFAULT_ROOM };
  const m1 = createMonitorFromPreset('27-qhd', 'mon-1', 'Lower 27"', 0);
  const m2 = createMonitorFromPreset('27-qhd', 'mon-2', 'Upper 27"', 2);
  const mid = room.deskWidth / 2;
  const bottom = room.deskHeight + 14;
  const faceDepth = 24;

  return {
    version: 4,
    name: 'Stacked Dual Setup',
    room,
    monitors: [m1, m2],
    arms: [
      createArmFromPreset('wall-gas-std', 'arm-1', 'Lower Arm', mid - 22, 102, m1.id),
      createArmFromPreset('wall-gas-std', 'arm-2', 'Upper Arm', mid + 22, 138, m2.id),
    ],
    layouts: [
      {
        id: 'stacked',
        name: 'Stacked',
        poses: {
          [m1.id]: fromDesiredCenter(mid, bottom + m1.height / 2, faceDepth, 0, m1),
          [m2.id]: { ...fromDesiredCenter(mid, bottom + m1.height + m2.height / 2 + 1, faceDepth + 1, 0, m2), pitch: 12 },
        },
      },
    ],
    activeLayoutId: 'stacked',
  };
}

function buildUltrawideSide(): ProjectDocument {
  const room = { ...DEFAULT_ROOM, deskWidth: 180, eyeX: 90 };
  const m1 = createMonitorFromPreset('34-uw', 'mon-1', '34" Ultrawide', 0);
  const m2 = createMonitorFromPreset('24-fhd', 'mon-2', 'Vertical 24"', 3);
  const mid = room.deskWidth / 2;
  const bottom = room.deskHeight + 16;
  const faceDepth = 26;

  return {
    version: 4,
    name: 'Ultrawide + Side',
    room,
    monitors: [m1, m2],
    arms: [
      createArmFromPreset('wall-gas-long', 'arm-1', 'Ultrawide Arm', mid - 6, 110, m1.id),
      createArmFromPreset('wall-gas-std', 'arm-2', 'Side Arm', mid + 58, 112, m2.id),
    ],
    layouts: [
      {
        id: 'ultrawide-side',
        name: 'Ultrawide + Side',
        poses: {
          [m1.id]: fromDesiredCenter(mid - 10, bottom + m1.height / 2, faceDepth, 0, m1),
          [m2.id]: { ...fromDesiredCenter(mid - 10 + m1.width / 2 + m2.height / 2 + 1.5, bottom + m2.width / 2 - 4, faceDepth + 4, -90, m2), yaw: -16 },
        },
      },
    ],
    activeLayoutId: 'ultrawide-side',
  };
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  { id: 'dual-horizontal', name: 'Dual Horizontal', description: 'Two 27" displays side by side on wall arms', build: buildDualHorizontal },
  { id: 'main-vertical-side', name: 'Main + Vertical Side', description: '27" landscape main + 24" portrait side on desk clamps', build: buildMainVerticalSide },
  { id: 'stacked', name: 'Stacked', description: 'Vertical dual 27" stack on wall arms', build: buildStacked },
  { id: 'ultrawide-side', name: 'Ultrawide + Side', description: '34" ultrawide + 24" vertical side display', build: buildUltrawideSide },
];

export function makeDefaultProject(): ProjectDocument {
  return buildDualHorizontal();
}
