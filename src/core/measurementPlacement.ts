// Screen-space annotation layout only; no physical geometry or camera dependency.
export interface Point2 { x: number; y: number }
export interface LabelRect extends Point2 { width: number; height: number }
export const MAX_LABEL_LEADER = 96;
const overlaps = (a: LabelRect, b: LabelRect, gap: number) =>
  a.x < b.x+b.width+gap && a.x+a.width > b.x-gap && a.y < b.y+b.height+gap && a.y+a.height > b.y-gap;

export function placeMeasurementLabel(anchor: Point2, width: number, height: number,
  viewport: {width: number; height: number}, blocked: LabelRect[], previous?: Point2): Point2 | null {
  const rect = (p: Point2): LabelRect => ({x:anchor.x+p.x-width/2,y:anchor.y+p.y-height/2,width,height});
  const leader = (p: Point2) => Math.hypot(Math.max(0,Math.abs(p.x)-width/2),Math.max(0,Math.abs(p.y)-height/2));
  const fits = (p: Point2, gap: number) => {
    const r=rect(p);
    return leader(p)<=MAX_LABEL_LEADER && r.x>=10 && r.y>=10
      && r.x+width<=viewport.width-10 && r.y+height<=viewport.height-10
      && !blocked.some(b=>overlaps(r,b,gap));
  };
  // Retain an offset relative to the actual measurement, rather than chasing a
  // newly optimal candidate every frame. Extra clearance on relocation provides
  // hysteresis near obstacle edges, preventing repeated side changes.
  if (previous && fits(previous,2)) return previous;
  const preferred=previous ?? {x:0,y:-28};
  const xs=[0,-width/2-24,width/2+24,preferred.x];
  const ys=[-28,28,-60,60,preferred.y];
  for (const b of blocked) {
    xs.push(b.x-anchor.x-width/2-10,b.x+b.width-anchor.x+width/2+10);
    ys.push(b.y-anchor.y-height/2-10,b.y+b.height-anchor.y+height/2+10);
  }
  xs.push(10+width/2-anchor.x,viewport.width-10-width/2-anchor.x);
  ys.push(10+height/2-anchor.y,viewport.height-10-height/2-anchor.y);
  let best: Point2 | null=null, score=Infinity;
  for (const x of xs) for (const y of ys) {
    const p={x,y};
    if (!fits(p,10)) continue;
    const cost=leader(p)+Math.hypot(x,y)*.15+Math.hypot(x-preferred.x,y-preferred.y)*.65;
    if (cost<score) { best=p;score=cost; }
  }
  return best;
}
