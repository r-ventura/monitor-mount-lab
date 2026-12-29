import { useMemo } from 'react';
import * as THREE from 'three';
import type { ArmSolution } from '../core/armSolver';
import type { Vec3 } from '../core/measurements';
import type { ArmItem } from '../core/types';

function toScene(v: Vec3, deskWidth: number): THREE.Vector3 {
  return new THREE.Vector3(v[0] / 10 - deskWidth / 2, v[2] / 10, v[1] / 10);
}

/** Sculpted oval-profile articulated arm housing segment between two 3D points. */
function SculptedArmSegment({
  start,
  end,
  width,
  depth,
  color,
  trimColor,
}: {
  start: THREE.Vector3;
  end: THREE.Vector3;
  width: number;
  depth: number;
  color: string;
  trimColor: string;
}) {
  const { mid, len, quat } = useMemo(() => {
    const dir = new THREE.Vector3().subVectors(end, start);
    const length = dir.length();
    const midpoint = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
    const q = new THREE.Quaternion();
    if (length > 1e-4) {
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    }
    return { mid: midpoint, len: Math.max(0.5, length), quat: q };
  }, [start, end]);

  return (
    <group position={mid} quaternion={quat}>
      {/* Main sculpted housing */}
      <mesh scale={[width, 1, depth]}>
        <cylinderGeometry args={[0.92, 1.08, len, 24]} />
        <meshStandardMaterial color={color} roughness={0.38} metalness={0.42} />
      </mesh>
      {/* Subtle recessed side trim */}
      <mesh position={[0, 0, depth * 0.42]} scale={[width * 0.62, 1, depth * 0.45]}>
        <boxGeometry args={[1, Math.max(0.4, len * 0.78), 1]} />
        <meshStandardMaterial color={trimColor} roughness={0.45} metalness={0.35} />
      </mesh>
    </group>
  );
}

/** Rounded-rectangle extruded wall mounting plate. */
function RoundedWallPlate({ color }: { color: string }) {
  const geometry = useMemo(() => {
    const w = 5.0;
    const h = 16.8;
    const r = 1.4;
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2 + r, -h / 2);
    shape.lineTo(w / 2 - r, -h / 2);
    shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    shape.lineTo(w / 2, h / 2 - r);
    shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    shape.lineTo(-w / 2 + r, h / 2);
    shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    shape.lineTo(-w / 2, -h / 2 + r);
    shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    return new THREE.ExtrudeGeometry(shape, {
      depth: 0.9,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.14,
      bevelThickness: 0.14,
    });
  }, []);

  return (
    <group>
      <mesh geometry={geometry}>
        <meshStandardMaterial color={color} roughness={0.4} metalness={0.48} />
      </mesh>
      {[-5.6, 5.6].map(y => (
        <mesh key={y} position={[0, y, 1.06]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.55, 0.55, 0.25, 20]} />
          <meshStandardMaterial color="#1d2024" roughness={0.35} metalness={0.65} />
        </mesh>
      ))}
    </group>
  );
}

function ReachEnvelope({
  arm,
  basePivot,
  selected,
}: {
  arm: ArmItem;
  basePivot: THREE.Vector3;
  selected: boolean;
}) {
  const maxR = arm.lowerLength + arm.upperLength;
  const minR = Math.abs(arm.lowerLength - arm.upperLength);
  const elevMinZ = arm.upperLength * Math.sin((arm.limits.elevationMin * Math.PI) / 180);
  const elevMaxZ = arm.upperLength * Math.sin((arm.limits.elevationMax * Math.PI) / 180);
  const bandHeight = Math.max(2, elevMaxZ - elevMinZ);
  const bandCenterY = (elevMinZ + elevMaxZ) / 2;

  const startAngle = ((90 - arm.limits.baseYawMax) * Math.PI) / 180;
  const sweepAngle = Math.min(Math.PI * 2, ((arm.limits.baseYawMax - arm.limits.baseYawMin) * Math.PI) / 180);
  const color = selected ? '#dcdcdc' : '#8a8a8a';

  return (
    <group position={basePivot}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[Math.max(1, minR), maxR, 48, 1, -startAngle - sweepAngle, sweepAngle]} />
        <meshBasicMaterial color={color} transparent opacity={selected ? 0.13 : 0.06} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh position={[0, bandCenterY, 0]} rotation={[0, Math.PI / 2 - (arm.limits.baseYawMax * Math.PI) / 180, 0]}>
        <cylinderGeometry args={[maxR, maxR, bandHeight, 36, 1, true, 0, sweepAngle]} />
        <meshBasicMaterial color={color} transparent opacity={selected ? 0.1 : 0.04} side={THREE.DoubleSide} wireframe depthWrite={false} />
      </mesh>
    </group>
  );
}

export function ArmAssembly3D({
  arm,
  solution,
  deskWidth,
  selected,
  showReachEnvelope,
  onSelect,
}: {
  arm: ArmItem;
  solution: ArmSolution;
  deskWidth: number;
  selected: boolean;
  showReachEnvelope: boolean;
  onSelect: (id: string) => void;
}) {
  const anchor = useMemo(() => toScene(solution.anchor, deskWidth), [solution.anchor, deskWidth]);
  const basePivot = useMemo(() => toScene(solution.basePivot, deskWidth), [solution.basePivot, deskWidth]);
  const elbow = useMemo(() => toScene(solution.elbow, deskWidth), [solution.elbow, deskWidth]);
  const wrist = useMemo(() => toScene(solution.wrist, deskWidth), [solution.wrist, deskWidth]);
  const vesa = useMemo(() => toScene(solution.vesaActual, deskWidth), [solution.vesaActual, deskWidth]);

  const hasWarning = !solution.reachable || solution.warnings.length > 0;
  const bodyColor = hasWarning ? '#8a693b' : selected ? '#545961' : '#3d4147';
  const trimColor = hasWarning ? '#6b502a' : selected ? '#383c42' : '#292c31';
  const jointColor = hasWarning ? '#a88046' : selected ? '#626872' : '#454a52';
  const capColor = '#202328';

  return (
    <group
      name={`arm-${arm.id}`}
      onClick={e => {
        e.stopPropagation();
        if (e.delta <= 2) onSelect(arm.id);
      }}
    >
      {/* Anchor hardware: Sculpted Wall Plate or Desk Clamp */}
      {arm.mountType === 'wall' ? (
        <group position={anchor}>
          <RoundedWallPlate color={bodyColor} />
          <SculptedArmSegment
            start={new THREE.Vector3(0, 0, 0.8)}
            end={new THREE.Vector3(0, 0, arm.standoff)}
            width={1.7}
            depth={2.1}
            color={jointColor}
            trimColor={trimColor}
          />
        </group>
      ) : (
        <group position={anchor}>
          <mesh position={[0, 0.7, 0]}>
            <boxGeometry args={[9.0, 1.4, 9.0]} />
            <meshStandardMaterial color={bodyColor} roughness={0.4} metalness={0.48} />
          </mesh>
          <mesh position={[0, -2.5, -3.7]}>
            <boxGeometry args={[6.8, 6.4, 1.5]} />
            <meshStandardMaterial color={trimColor} roughness={0.42} metalness={0.48} />
          </mesh>
          <SculptedArmSegment
            start={new THREE.Vector3(0, 0.7, 0)}
            end={new THREE.Vector3(0, arm.standoff, 0)}
            width={1.9}
            depth={1.9}
            color={jointColor}
            trimColor={trimColor}
          />
        </group>
      )}

      {/* Base swivel housing */}
      <group position={basePivot}>
        <mesh>
          <cylinderGeometry args={[2.3, 2.3, 4.8, 28]} />
          <meshStandardMaterial color={jointColor} roughness={0.35} metalness={0.55} />
        </mesh>
        <mesh position={[0, 2.45, 0]}>
          <cylinderGeometry args={[1.6, 1.6, 0.2, 24]} />
          <meshStandardMaterial color={capColor} roughness={0.4} metalness={0.5} />
        </mesh>
      </group>

      {/* Lower link (L1) */}
      <SculptedArmSegment start={basePivot} end={elbow} width={1.85} depth={2.25} color={bodyColor} trimColor={trimColor} />

      {/* Elbow pivot housing */}
      <group position={elbow}>
        <mesh>
          <cylinderGeometry args={[2.25, 2.25, 5.2, 28]} />
          <meshStandardMaterial color={jointColor} roughness={0.35} metalness={0.55} />
        </mesh>
        <mesh position={[0, 2.65, 0]}>
          <cylinderGeometry args={[1.55, 1.55, 0.22, 24]} />
          <meshStandardMaterial color={capColor} roughness={0.4} metalness={0.5} />
        </mesh>
      </group>

      {/* Upper gas spring arm (L2) */}
      <SculptedArmSegment start={elbow} end={wrist} width={2.15} depth={2.65} color={bodyColor} trimColor={trimColor} />

      {/* Wrist & VESA head carrier */}
      <group position={wrist}>
        <mesh>
          <cylinderGeometry args={[1.85, 1.85, 4.0, 24]} />
          <meshStandardMaterial color={jointColor} roughness={0.35} metalness={0.55} />
        </mesh>
      </group>
      <SculptedArmSegment start={wrist} end={vesa} width={1.35} depth={1.55} color={trimColor} trimColor={capColor} />

      {/* Reach envelope visualization */}
      {showReachEnvelope && <ReachEnvelope arm={arm} basePivot={basePivot} selected={selected} />}
    </group>
  );
}
