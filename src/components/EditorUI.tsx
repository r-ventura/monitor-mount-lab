import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
const round = (n: number, decimals: number) => Number(n.toFixed(decimals));

export function ViewportCrop() {
  const get = useThree(state => state.get);
  const size = useThree(state => state.size);
  const initialWidth = useRef<number | null>(null);
  useLayoutEffect(() => {
    const cam = get().camera;
    if (!(cam instanceof THREE.PerspectiveCamera) || !size.width || !size.height) return;
    initialWidth.current ??= size.width;
    const wasManual = cam.manual;
    cam.manual = true;
    // The inspector reveals/covers the right side of the initial view, without panning it.
    cam.setViewOffset(initialWidth.current, size.height, 0, 0, size.width, size.height);
    return () => {
      cam.manual = wasManual;
      cam.clearViewOffset();
    };
  }, [get, size.width, size.height]);
  return null;
}


type FieldProps = { label: string; caption?: string; value: number; min: number; max: number; step?: number;
  unit?: string; onChange: (v: number) => void; slider?: boolean; precision?: number };
export function Field({ label, caption, value, min, max, step = .5, unit = 'cm', onChange, slider = true, precision = 1 }: FieldProps) {
  const handle = (next: string) => { const num = Number(next); if (next.trim() !== '' && Number.isFinite(num)) onChange(num); };
  return <div className="field">
    <div className="field-heading"><label title={label}>{caption ?? label}</label><div className="field-number">
      <input aria-label={label} type="number" min={min} max={max} step={step} value={round(value,precision)} onChange={e=>handle(e.target.value)}/>
      <span>{unit}</span>
    </div></div>
    {slider && <input aria-label={`${label} slider`} type="range" min={min} max={max} step={step}
      value={Math.min(max,Math.max(min,value))} onChange={e=>onChange(Number(e.target.value))}/>}
  </div>;
}
export function PanelSection({ title, subtitle, children, defaultOpen = true }: {
  title: string; subtitle?: string; children: ReactNode; defaultOpen?: boolean;
}) { return <details className="section" open={defaultOpen ? true : undefined}>
  <summary><span>{title}{subtitle && <small>{subtitle}</small>}</span><span className="chevron">⌄</span></summary>
  <div className="section-body">{children}</div>
</details>; }
export function Button({ children, active, onClick, disabled, title, className = '' }: {
  children: ReactNode; active?: boolean; onClick?: () => void; disabled?: boolean; title?: string; className?: string;
}) { return <button type="button" className={`ui-button ${active?'active':''} ${className}`}
  onClick={onClick} disabled={disabled} title={title}>{children}</button>; }

