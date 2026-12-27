import React, { useMemo, useState } from 'react';
import { Folder } from 'lucide-react';
import { formatBytes } from '../utils/format';

export interface CircleSegment {
  id: string;
  label: string;
  size: number;
  color: string;
  isDirectory?: boolean;
  meta?: string;
  onClick?: () => void;
}

interface CircleChartProps {
  segments: CircleSegment[];
  totalBytes: number;
  centerLabel: string;
  emptyText?: string;
  hintText?: string;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  startAngle: number,
  endAngle: number
): string {
  const span = endAngle - startAngle;
  if (span >= 359.99) {
    // Full circle using two 180-deg arcs
    return [
      describeArc(cx, cy, rOuter, rInner, startAngle, startAngle + 180),
      describeArc(cx, cy, rOuter, rInner, startAngle + 180, startAngle + 359.99),
    ].join(' ');
  }
  const p1 = polarToCartesian(cx, cy, rOuter, startAngle);
  const p2 = polarToCartesian(cx, cy, rOuter, endAngle);
  const p3 = polarToCartesian(cx, cy, rInner, endAngle);
  const p4 = polarToCartesian(cx, cy, rInner, startAngle);
  const largeArc = span > 180 ? 1 : 0;
  return [
    `M ${p1.x} ${p1.y}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x} ${p4.y}`,
    'Z',
  ].join(' ');
}

export const CircleChart: React.FC<CircleChartProps> = ({
  segments,
  totalBytes,
  centerLabel,
  emptyText = 'No data to display.',
  hintText,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const arcs = useMemo(() => {
    const valid = segments.filter((s) => s.size > 0);
    const sum = valid.reduce((acc, s) => acc + s.size, 0);
    if (sum <= 0) return [];

    // Group tiny tail slices (< 1% beyond top 10) into "Other smaller items" for a clean circle
    const top: CircleSegment[] = [];
    let otherSize = 0;
    for (let i = 0; i < valid.length; i++) {
      if (i < 10 && valid[i].size / sum >= 0.008) {
        top.push(valid[i]);
      } else {
        otherSize += valid[i].size;
      }
    }
    if (otherSize > 0) {
      top.push({
        id: '__other_tail__',
        label: 'Smaller items',
        size: otherSize,
        color: '#475569',
      });
    }

    let curAngle = 0;
    return top.map((seg) => {
      const pct = (seg.size / sum) * 100;
      const angle = (seg.size / sum) * 360;
      const start = curAngle;
      const end = curAngle + angle;
      curAngle = end;
      return {
        ...seg,
        pct,
        start,
        end,
        path: describeArc(90, 90, 82, 52, start, Math.max(start + 0.5, end - 0.6)),
      };
    });
  }, [segments]);

  const hovered = arcs.find((a) => a.id === hoveredId) || null;

  if (arcs.length === 0) {
    return <div className="treemap-empty" style={{ padding: 24 }}>{emptyText}</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div className="circle-chart-layout">
        <svg viewBox="0 0 180 180" className="circle-svg">
          {arcs.map((a) => {
            const isHov = hoveredId === a.id;
            return (
              <path
                key={a.id}
                d={a.path}
                fill={a.color}
                opacity={hoveredId && !isHov ? 0.55 : 1}
                style={{
                  cursor: a.onClick ? 'pointer' : 'default',
                  transition: 'opacity 0.12s, transform 0.12s',
                  transformOrigin: '90px 90px',
                  transform: isHov ? 'scale(1.03)' : 'scale(1)',
                }}
                onMouseEnter={() => setHoveredId(a.id)}
                onMouseLeave={() => setHoveredId((c) => (c === a.id ? null : c))}
                onClick={() => a.onClick?.()}
              >
                <title>{`${a.label}: ${formatBytes(a.size)} (${a.pct.toFixed(1)}%)`}</title>
              </path>
            );
          })}
          <text
            x="90"
            y="84"
            textAnchor="middle"
            fill="#f1f5f9"
            fontSize="15"
            fontWeight="700"
          >
            {formatBytes(hovered ? hovered.size : totalBytes)}
          </text>
          <text
            x="90"
            y="102"
            textAnchor="middle"
            fill="#94a3b8"
            fontSize="10"
          >
            {hovered
              ? `${hovered.pct.toFixed(1)}% · ${hovered.label.slice(0, 14)}${hovered.label.length > 14 ? '…' : ''}`
              : centerLabel}
          </text>
        </svg>

        <div className="circle-legend">
          {arcs.map((a) => {
            const isHov = hoveredId === a.id;
            return (
              <button
                key={a.id}
                type="button"
                className={`circle-legend-row ${isHov ? 'hovered' : ''}`}
                onMouseEnter={() => setHoveredId(a.id)}
                onMouseLeave={() => setHoveredId((c) => (c === a.id ? null : c))}
                onClick={() => a.onClick?.()}
                style={{ cursor: a.onClick ? 'pointer' : 'default' }}
                title={a.meta || a.label}
              >
                <span className="cat-dot" style={{ backgroundColor: a.color, flexShrink: 0 }} />
                {a.isDirectory && <Folder size={12} color="#60a5fa" style={{ flexShrink: 0 }} />}
                <span className="circle-legend-name">{a.label}</span>
                <span className="circle-legend-size">{formatBytes(a.size)}</span>
                <span className="circle-legend-pct">{a.pct.toFixed(1)}%</span>
              </button>
            );
          })}
        </div>
      </div>

      {hintText && (
        <div style={{ fontSize: 11, color: '#64748b' }}>
          {hovered?.meta ? <span className="mono">{hovered.meta}</span> : hintText}
        </div>
      )}
    </div>
  );
};
