import { describe, expect, it } from 'vitest';
import { analyzeProject } from '../src/core/editorMeasurements';
import { dimensionText, selectDimensions } from '../src/core/measurementDisplay';
import { makeDefaultProject } from '../src/core/presets';

describe('contextual measurement selection', () => {
  it('returns no annotations when visibility is off', () => {
    const doc = makeDefaultProject();
    const { measurements } = analyzeProject(doc);
    expect(selectDimensions(measurements, 'perspective', 'off', doc.monitors[0].id)).toEqual([]);
  });

  it('limits perspective view to two concise selected-monitor annotations', () => {
    const doc = makeDefaultProject();
    const { measurements } = analyzeProject(doc);
    const dims = selectDimensions(measurements, 'perspective', 'contextual', doc.monitors[0].id);
    expect(dims).toHaveLength(2);
    expect(dims.every(d => dimensionText(d).includes('cm'))).toBe(true);
  });

  it('switches perspective annotations dynamically during lateral edits', () => {
    const doc = makeDefaultProject();
    const { measurements } = analyzeProject(doc);
    const dims = selectDimensions(measurements, 'perspective', 'contextual', doc.monitors[0].id, { lateral: true });
    expect(dims.some(d => d.highlighted)).toBe(true);
    expect(dims.some(d => d.id.includes('gap'))).toBe(true);
  });

  it('includes orthographic view gaps and facing deltas in front and top views', () => {
    const doc = makeDefaultProject();
    const { measurements } = analyzeProject(doc);
    const front = selectDimensions(measurements, 'front', 'contextual', doc.monitors[0].id);
    const top = selectDimensions(measurements, 'top', 'all', doc.monitors[0].id);
    expect(front.some(d => d.id.includes('front-gap'))).toBe(true);
    expect(top.some(d => d.id.includes('wall'))).toBe(true);
  });
});
