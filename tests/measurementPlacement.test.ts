import { describe, expect, it } from 'vitest';
import { MAX_LABEL_LEADER, placeMeasurementLabel } from '../src/core/measurementPlacement';

describe('local measurement label placement', () => {
  const viewport={width:1200,height:800};
  it('keeps labels local rather than falling back to a free viewport edge', () => {
    const anchor={x:600,y:400};
    expect(placeMeasurementLabel(anchor,180,22,viewport,[{x:350,y:150,width:500,height:500}])).toBeNull();
    const p=placeMeasurementLabel(anchor,180,22,viewport,[{x:515,y:315,width:170,height:170}])!;
    expect(p).not.toBeNull();
    expect(Math.hypot(Math.max(0,Math.abs(p.x)-90),Math.max(0,Math.abs(p.y)-11))).toBeLessThanOrEqual(MAX_LABEL_LEADER);
  });
  it('follows its anchor without changing sides when a slightly shorter location opens', () => {
    const obstacle={x:515,y:315,width:170,height:170};
    const first=placeMeasurementLabel({x:600,y:400},180,22,viewport,[obstacle])!;
    for (let i=0;i<60;i++) {
      const anchor={x:600+Math.sin(i)*.8,y:400+Math.cos(i)*.8};
      expect(placeMeasurementLabel(anchor,180,22,viewport,[obstacle],first)).toEqual(first);
    }
    expect(placeMeasurementLabel({x:600,y:400},180,22,viewport,[],first)).toEqual(first);
  });
  it('relocates when genuinely blocked, with clearance to avoid immediate oscillation', () => {
    const anchor={x:600,y:400},previous={x:0,y:-28};
    const obstacle={x:560,y:355,width:80,height:35};
    const next=placeMeasurementLabel(anchor,180,22,viewport,[obstacle],previous)!;
    expect(next).not.toBeNull();expect(next).not.toEqual(previous);
    expect(placeMeasurementLabel({x:600.5,y:400.5},180,22,viewport,[obstacle],next)).toEqual(next);
  });
  it('keeps the entire label in bounds without dragging distant measurements onto the edge', () => {
    const p=placeMeasurementLabel({x:25,y:400},180,22,viewport,[])!;
    expect(25+p.x-90).toBeGreaterThanOrEqual(10);
    expect(placeMeasurementLabel({x:-500,y:400},180,22,viewport,[])).toBeNull();
  });
});
