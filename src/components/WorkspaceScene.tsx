import { useEffect, useMemo, useRef } from 'react';
import type { ComponentRef, RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { rad } from '../core/editor';
import type { MonitorItem, RoomSettings } from '../core/types';

export type CameraPreset = 'perspective' | 'front' | 'top' | 'side';

export function wallOpacityForCameraZ(cameraZ: number) {
  const behind = THREE.MathUtils.smoothstep(-cameraZ, 20, 60);
  return 1 - 0.82 * behind;
}

function ScreenMaterial({
  index,
  roll,
  spec,
  selected,
}: {
  index: number;
  roll: number;
  spec: MonitorItem;
  selected: boolean;
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = Math.max(128, Math.round((1024 * spec.height) / spec.width));
    const context = canvas.getContext('2d')!;
    const pixelsPerCm = canvas.width / spec.width;

    // Clean architectural matte gray face & bezel (zero competing depth layers)
    context.fillStyle = '#9f9f9f';
    context.fillRect(0, 0, canvas.width, canvas.height);

    const bezel = Math.max(2, spec.bezel * pixelsPerCm);
    context.fillStyle = selected ? '#c7c7c7' : '#b8b8b8';
    context.fillRect(bezel, bezel, canvas.width - 2 * bezel, canvas.height - 2 * bezel);

    // Centered crisp dark display number (counter-rotated for portrait readability)
    context.save();
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(rad(roll));
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const numSize = Math.min(canvas.width, canvas.height) * 0.34;
    context.font = `500 ${numSize}px -apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", "Segoe UI", sans-serif`;
    context.fillStyle = '#303030';
    context.fillText(String(index), 0, 0);
    context.restore();

    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    result.needsUpdate = true;
    return result;
  }, [index, roll, spec.width, spec.height, spec.bezel, selected]);

  useEffect(() => () => texture.dispose(), [texture]);
  return <meshBasicMaterial attach="material-4" name={`screen-material-${spec.id}`} map={texture} toneMapped={false} />;
}

export function MonitorBody({
  spec,
  index,
  selected,
  roll,
  hasWarning,
}: {
  spec: MonitorItem;
  index: number;
  selected: boolean;
  roll: number;
  hasWarning?: boolean;
}) {
  const cx = spec.width / 2 - spec.vesaLeft;
  const cy = spec.vesaTop - spec.height / 2;
  const z = spec.thickness / 2;

  return (
    <group>
      {/* Monitor chassis pivoted at rear VESA center */}
      <mesh name={`monitor-body-${spec.id}`} position={[cx, cy, z]}>
        <boxGeometry args={[spec.width, spec.height, spec.thickness]} />
        {[0, 1, 2, 3, 5].map(side => (
          <meshStandardMaterial key={side} attach={`material-${side}`} color="#a3a3a3" roughness={0.85} metalness={0} />
        ))}
        <ScreenMaterial index={index} roll={roll} spec={spec} selected={selected} />
      </mesh>

      {/* Subtle dark stripe denoting the original lower bezel (remains visible in portrait) */}
      <mesh position={[cx, spec.vesaTop - spec.height + 0.43, spec.thickness + 0.18]}>
        <boxGeometry args={[Math.min(19, spec.width * 0.36), 0.56, 0.21]} />
        <meshBasicMaterial color="#404040" toneMapped={false} />
      </mesh>
      <mesh position={[cx, spec.vesaTop - 0.58, spec.thickness + 0.16]}>
        <boxGeometry args={[2.6, 0.24, 0.17]} />
        <meshBasicMaterial color="#505050" />
      </mesh>

      {/* Rear VESA mount plate */}
      <mesh position={[0, 0, -0.22]}>
        <boxGeometry args={[Math.min(9, spec.width - 2), Math.min(9, spec.height - 2), 0.44]} />
        <meshStandardMaterial color="#575757" />
      </mesh>

      {/* Selection or warning outline */}
      {(selected || hasWarning) && (
        <lineSegments position={[cx, cy, z]}>
          <edgesGeometry args={[new THREE.BoxGeometry(spec.width + 0.45, spec.height + 0.45, spec.thickness + 0.45)]} />
          <lineBasicMaterial color={hasWarning ? '#d4a054' : '#dddddd'} />
        </lineSegments>
      )}
    </group>
  );
}

export function Room({ room, eyeTarget }: { room: RoomSettings; eyeTarget: THREE.Vector3 | null }) {
  const wallWidth = Math.max(room.wallWidth, room.deskWidth + 45);
  const shelfY = room.shelfHeight;
  const shelfWidth = Math.max(room.shelfWidth, room.deskWidth);
  const shelfMaterial = useRef<THREE.MeshStandardMaterial>(null);
  const wallMaterial = useRef<THREE.MeshStandardMaterial>(null);

  useFrame(({ camera }) => {
    if (shelfMaterial.current) {
      const above = THREE.MathUtils.smoothstep(camera.position.y, shelfY + 35, shelfY + 65);
      shelfMaterial.current.opacity = 1 - 0.88 * above;
      shelfMaterial.current.depthWrite = above === 0;
    }
    if (wallMaterial.current) {
      const opacity = wallOpacityForCameraZ(camera.position.z);
      wallMaterial.current.opacity = opacity;
      wallMaterial.current.depthWrite = opacity === 1;
    }
  });

  const eye = useMemo(
    () => new THREE.Vector3(room.eyeX - room.deskWidth / 2, room.eyeHeight, room.eyeDepth),
    [room.eyeX, room.deskWidth, room.eyeHeight, room.eyeDepth],
  );
  const sightPoints = useMemo(() => (eyeTarget ? [eye, eyeTarget] : null), [eye, eyeTarget]);
  const deskCenterZ = room.wallClearance + room.deskDepth / 2;

  return (
    <group>
      {/* Back wall (front face at Z = 0) */}
      <mesh name="wall" position={[0, room.wallHeight / 2, -2.5]}>
        <boxGeometry args={[wallWidth, room.wallHeight, 5]} />
        <meshStandardMaterial ref={wallMaterial} color="#343434" roughness={1} transparent />
      </mesh>

      {/* Desktop */}
      <mesh name="desktop" position={[0, room.deskHeight - room.deskThickness / 2, deskCenterZ]}>
        <boxGeometry args={[room.deskWidth, room.deskThickness, room.deskDepth]} />
        <meshStandardMaterial color="#686868" roughness={0.85} />
      </mesh>

      {/* Desk legs */}
      {[-1, 1].map(side => (
        <mesh
          key={side}
          position={[side * (room.deskWidth / 2 - 6), room.deskHeight / 2 - 2, room.wallClearance + room.deskDepth - 8]}
        >
          <boxGeometry args={[3.5, Math.max(5, room.deskHeight - 4), 3.5]} />
          <meshStandardMaterial color="#606060" />
        </mesh>
      ))}

      {/* Optional overhead shelf */}
      {room.showShelf && (
        <mesh name="shelf" position={[0, shelfY + 1.5, room.shelfDepth / 2]}>
          <boxGeometry args={[shelfWidth, 3, room.shelfDepth]} />
          <meshStandardMaterial ref={shelfMaterial} color="#707070" roughness={0.9} transparent />
        </mesh>
      )}

      {/* Viewer eye reference point and sight line */}
      <mesh name="eye-point" position={eye}>
        <sphereGeometry args={[1.2, 20, 16]} />
        <meshBasicMaterial color="#eeeeee" />
      </mesh>
      {sightPoints && (
        <Line name="eye-sight-line" points={sightPoints} color="#dddddd" lineWidth={1} transparent opacity={0.7} />
      )}
    </group>
  );
}

export function FloorGrid() {
  const { gl } = useThree();
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#1c1c1c';
    context.fillRect(0, 0, 256, 256);
    context.fillStyle = '#444444';
    for (let cell = 1; cell < 5; cell++) {
      const offset = Math.round((cell * 256) / 5);
      context.fillRect(offset, 0, 1, 256);
      context.fillRect(0, offset, 256, 1);
    }
    context.fillStyle = '#777777';
    context.fillRect(0, 0, 2, 256);
    context.fillRect(0, 0, 256, 2);
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    result.wrapS = result.wrapT = THREE.RepeatWrapping;
    result.repeat.set(64, 64); // 1600 cm floor: 25 cm major / 5 cm minor cells
    result.anisotropy = gl.capabilities.getMaxAnisotropy();
    result.minFilter = THREE.LinearMipmapLinearFilter;
    return result;
  }, [gl]);

  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh name="floor-grid" rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 150]}>
      <planeGeometry args={[1600, 1600]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}

export function CameraHandler({
  preset,
  revision,
  room,
  orbit,
  centerX = 0,
}: {
  preset: CameraPreset;
  revision: number;
  room: RoomSettings;
  centerX?: number;
  orbit: RefObject<ComponentRef<typeof OrbitControls> | null>;
}) {
  const { camera } = useThree();
  useEffect(() => {
    const target = new THREE.Vector3(centerX, room.deskHeight + 48, room.deskDepth / 3);
    const distance = Math.max(200, room.deskWidth * 1.65);
    const pos =
      preset === 'front'
        ? [0, target.y, distance]
        : preset === 'top'
          ? [0, target.y + distance, room.deskDepth / 2]
          : preset === 'side'
            ? [distance, target.y + 10, room.deskDepth / 2]
            : [distance * 0.65, target.y + distance * 0.45, distance * 0.92];
    camera.position.set(pos[0] + centerX, pos[1], pos[2]);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    orbit.current?.target.copy(target);
    orbit.current?.update();
  }, [camera, orbit, preset, revision, centerX, room.deskHeight, room.deskDepth, room.deskWidth]);
  return null;
}

export function WorkspaceLighting() {
  return (
    <>
      <color attach="background" args={['#141414']} />
      <ambientLight intensity={1.2} />
      <directionalLight position={[-95, 240, 180]} intensity={1.8} />
      <directionalLight position={[130, 120, -20]} intensity={0.6} />
    </>
  );
}
