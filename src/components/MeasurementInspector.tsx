import type { Clearance, MonitorMeasurements, SetupMeasurements } from '../core/measurements';
import { formatCm } from '../core/measurementDisplay';

const formatDistance = (c: Clearance, projected = false) =>
  c.status === 'intersecting'
    ? projected
      ? 'Overlap'
      : 'Intersecting'
    : c.status === 'touching'
      ? 'Touching'
      : `${formatCm(c.distance)} cm`;

export function MeasurementInspector({ measurements: m }: { measurements: SetupMeasurements }) {
  if (!m.monitors.length) {
    return <p className="help-note">Add a monitor to inspect live clearances and coordinates.</p>;
  }

  const row = (label: string, read: (n: MonitorMeasurements) => number | string | null, coordinate = false) => (
    <tr key={label}>
      <th scope="row">{label}</th>
      {m.monitors.map(mon => {
        const value = read(mon);
        return (
          <td key={mon.id} title={typeof value === 'number' ? `${Number((value / 10).toPrecision(10))} cm` : undefined}>
            {value === null
              ? '—'
              : typeof value === 'number'
                ? coordinate
                  ? (value / 10).toLocaleString('en-US', { maximumFractionDigits: 2 })
                  : formatCm(value)
                : value}
          </td>
        );
      })}
    </tr>
  );

  const table = (rows: ReturnType<typeof row>[]) => (
    <div className="table-scroll">
      <table className="measurement-table">
        <thead>
          <tr>
            <th>cm</th>
            {m.monitors.map(mon => (
              <th key={mon.id} title={mon.name}>
                #{mon.index}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );

  return (
    <div className="measurement-inspector">
      <details className="measurement-group" open>
        <summary>Position & elevation</summary>
        {table([
          row('VESA X', n => n.box.vesa[0], true),
          row('VESA Y (depth)', n => n.box.vesa[1], true),
          row('VESA Z (height)', n => n.box.vesa[2], true),
          row('Center vs eye', n => n.box.frontCenter[2] - m.room.eye[2]),
          row('Lowest edge Z', n => n.box.min[2]),
          row('Highest edge Z', n => n.box.max[2]),
          row('Desk clearance', n => `${formatCm(n.desk.clearance)}${n.desk.overFootprint ? '' : ' *'}`),
        ])}
      </details>

      <details className="measurement-group">
        <summary>Wall clearance & facing</summary>
        {table([
          row('Front center', n => n.wall.frontCenter),
          row('Front nearest', n => n.wall.frontNearest),
          row('Body nearest', n => n.wall.bodyNearest),
          row('Facing Δ', n => (n.facingError === null ? null : `${Math.abs(n.facingError).toFixed(1)}°`)),
        ])}
        <p className="help-note">Wall plane is Y = 0. Facing error is horizontal angle relative to the eye reference.</p>
      </details>

      {m.pairs.length > 0 && (
        <details className="measurement-group">
          <summary>Screen-to-screen gaps</summary>
          {m.pairs.map(pair => (
            <div key={`${pair.aId}-${pair.bId}`} className="pair-block">
              <div className="pair-title">
                #{pair.aIndex} {pair.aName} ↔ #{pair.bIndex} {pair.bName}
              </div>
              <dl className="measurement-pair">
                <div>
                  <dt>3D physical gap</dt>
                  <dd>{formatDistance(pair.physical)}</dd>
                </div>
                <div>
                  <dt>Front projected gap</dt>
                  <dd>{formatDistance(pair.projected.front, true)}</dd>
                </div>
                <div>
                  <dt>Front depth Δ</dt>
                  <dd>{formatCm(pair.frontDepthDifference)} cm</dd>
                </div>
                <div>
                  <dt>Top edge Δ</dt>
                  <dd>{formatCm(pair.topDifference)} cm</dd>
                </div>
              </dl>
            </div>
          ))}
        </details>
      )}

      <details className="measurement-group">
        <summary>Room & desk boundaries</summary>
        {table([
          ...(m.room.showShelf ? [row('Shelf clearance', n => `${formatCm(n.shelf.clearance)}${n.shelf.overFootprint ? '' : ' *'}`)] : []),
          row('Desk left overhang', n => n.overhang.left),
          row('Desk right overhang', n => n.overhang.right),
        ])}
        <p className="help-note">* indicates no horizontal footprint overlap with the surface.</p>
      </details>
    </div>
  );
}
