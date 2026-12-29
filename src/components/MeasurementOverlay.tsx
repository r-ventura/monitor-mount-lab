import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import type { RootState } from '@react-three/fiber';
import * as THREE from 'three';
import type { SetupMeasurements, Vec3 } from '../core/measurements';
import { dimensionText, selectDimensions } from '../core/measurementDisplay';
import type { EditImpact, MeasurementView, MeasurementVisibility } from '../core/measurementDisplay';
import { placeMeasurementLabel } from '../core/measurementPlacement';
import type { LabelRect, Point2 } from '../core/measurementPlacement';

export function MeasurementOverlay({
  measurements,
  view,
  visibility,
  selectedId,
  impact,
  scene,
}: {
  measurements: SetupMeasurements;
  view: MeasurementView;
  visibility: MeasurementVisibility;
  selectedId: string | null;
  impact: EditImpact | null;
  scene: RefObject<RootState | null>;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const dimensions = useMemo(
    () => selectDimensions(measurements, view, visibility, selectedId, impact),
    [measurements, view, visibility, selectedId, impact],
  );
  const previous = useRef<{ matrix: number[]; dimensions: typeof dimensions; width: number; height: number } | null>(null);
  const vector = useMemo(() => new THREE.Vector3(), []);
  const placements = useRef(new Map<string, { offset: Point2; normal: Point2 }>());

  useEffect(() => {
    placements.current.clear();
    previous.current = null;
  }, [view, selectedId, visibility]);

  useEffect(() => {
    if (!dimensions.length) return;
    let frame = 0;
    const update = () => {
      frame = requestAnimationFrame(update);
      const state = scene.current?.get();
      if (!state || !svg.current) return;
      const { camera, size } = state;
      const matrix = [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements];
      const last = previous.current;
      if (
        last?.dimensions === dimensions &&
        last.width === size.width &&
        last.height === size.height &&
        matrix.every((v, i) => Math.abs(v - last.matrix[i]) < 1e-6)
      ) {
        return;
      }
      previous.current = { matrix, dimensions, width: size.width, height: size.height };

      const project = (p: Vec3) => {
        vector.set((p[0] - measurements.room.deskWidth / 2) / 10, p[2] / 10, p[1] / 10).project(camera);
        return { x: ((vector.x + 1) * size.width) / 2, y: ((1 - vector.y) * size.height) / 2, z: vector.z };
      };

      const blocked: LabelRect[] = [
        { x: 0, y: 0, width: 380, height: 76 },
        { x: size.width - 140, y: 0, width: 140, height: 76 },
        { x: 0, y: size.height - 96, width: size.width, height: 96 },
      ];

      for (const mon of measurements.monitors) {
        const points = mon.box.corners.map(project).filter(p => p.z >= -1 && p.z <= 1);
        if (!points.length) continue;
        const x = Math.min(...points.map(p => p.x));
        const y = Math.min(...points.map(p => p.y));
        blocked.push({
          x: x - 8,
          y: y - 8,
          width: Math.max(...points.map(p => p.x)) - x + 16,
          height: Math.max(...points.map(p => p.y)) - y + 16,
        });
      }

      if (selectedId && measurements.byId[selectedId]) {
        const p = project(measurements.byId[selectedId].box.vesa);
        blocked.push({ x: p.x - 85, y: p.y - 85, width: 170, height: 170 });
      }

      for (let i = 0; i < dimensions.length; i++) {
        const d = dimensions[i];
        const group = svg.current.children[i] as SVGGElement | undefined;
        if (!group) continue;
        const a = project(d.a);
        const b = project(d.b);
        if ([a, b].some(p => p.z < -1 || p.z > 1 || p.x < 0 || p.x > size.width || p.y < 0 || p.y > size.height)) {
          group.style.display = 'none';
          continue;
        }
        const cached = placements.current.get(d.id);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        let nx = len > 4 ? -dy / len : cached?.normal.x ?? 0;
        let ny = len > 4 ? dx / len : cached?.normal.y ?? -1;
        if (cached && nx * cached.normal.x + ny * cached.normal.y < 0) {
          nx = -nx;
          ny = -ny;
        }
        const width = dimensionText(d).length * 6.2 + 16;
        const height = 22;
        const ax = a.x + nx * 22;
        const ay = a.y + ny * 22;
        const bx = b.x + nx * 22;
        const by = b.y + ny * 22;
        const anchor = { x: (ax + bx) / 2, y: (ay + by) / 2 };
        const offset = placeMeasurementLabel(anchor, width, height, size, blocked, cached?.offset);
        if (!offset) {
          group.style.display = 'none';
          continue;
        }
        placements.current.set(d.id, { offset, normal: { x: nx, y: ny } });
        const fit = { x: anchor.x + offset.x, y: anchor.y + offset.y };
        group.style.display = '';
        blocked.push({ x: fit.x - width / 2 - 5, y: fit.y - height / 2 - 5, width: width + 10, height: height + 10 });
        const extension = group.children[0] as SVGPathElement;
        const line = group.children[1] as SVGPathElement;
        const rect = group.children[2] as SVGRectElement;
        const text = group.children[3] as SVGTextElement;
        const endX = Math.max(fit.x - width / 2, Math.min(fit.x + width / 2, anchor.x));
        const endY = Math.max(fit.y - height / 2, Math.min(fit.y + height / 2, anchor.y));
        extension.setAttribute('d', `M${a.x},${a.y}L${ax},${ay}M${b.x},${b.y}L${bx},${by}M${anchor.x},${anchor.y}L${endX},${endY}`);
        line.setAttribute(
          'd',
          len < 4
            ? ''
            : `M${ax},${ay}L${bx},${by}M${ax - nx * 3},${ay - ny * 3}L${ax + nx * 3},${ay + ny * 3}M${bx - nx * 3},${by - ny * 3}L${bx + nx * 3},${by + ny * 3}`,
        );
        rect.setAttribute('x', String(fit.x - width / 2));
        rect.setAttribute('y', String(fit.y - height / 2));
        rect.setAttribute('width', String(width));
        rect.setAttribute('height', String(height));
        text.setAttribute('x', String(fit.x));
        text.setAttribute('y', String(fit.y + 0.5));
      }
    };
    update();
    return () => cancelAnimationFrame(frame);
  }, [scene, measurements, dimensions, selectedId, vector]);

  if (!dimensions.length) return null;
  return (
    <div className="measurement-layer">
      <svg ref={svg} className="measurement-overlay" width="100%" height="100%" aria-hidden="true">
        {dimensions.map(d => (
          <g key={d.id} data-dimension={d.id} data-highlighted={d.highlighted ? 'true' : 'false'}>
            <path className="measurement-extension" />
            <path className="measurement-line" />
            <rect rx="3" />
            <text textAnchor="middle" dominantBaseline="middle">
              {dimensionText(d)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
