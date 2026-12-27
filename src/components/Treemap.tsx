import React, { useMemo, useState } from 'react';
import { Folder, File } from 'lucide-react';
import { DiskNode } from '../types';
import { CATEGORY_COLORS, formatBytes } from '../utils/format';

interface TreemapProps {
  node: DiskNode;
  selectedPath: string | null;
  onSelect: (node: DiskNode) => void;
  onDrillDown: (node: DiskNode) => void;
}

interface LayoutRect {
  node: DiskNode;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

const FOLDER_PALETTE = [
  '#2563eb',
  '#4f46e5',
  '#0891b2',
  '#0d9488',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#ca8a04',
];

function computeSquarifiedLayout(
  items: DiskNode[],
  width: number,
  height: number
): LayoutRect[] {
  const valid = items.filter((i) => i.size > 0);
  if (valid.length === 0 || width <= 0 || height <= 0) return [];

  // Cap visible blocks at 40 and group tail into "Other smaller items" visually if needed
  const top = valid.slice(0, 40);
  const totalSize = top.reduce((sum, n) => sum + n.size, 0);
  if (totalSize <= 0) return [];

  const rects: LayoutRect[] = [];
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;

  const areas = top.map((n, idx) => ({
    node: n,
    area: (n.size / totalSize) * width * height,
    color: n.isDirectory
      ? FOLDER_PALETTE[idx % FOLDER_PALETTE.length]
      : CATEGORY_COLORS[n.category]?.color ?? '#64748b',
  }));

  function worstRatio(row: typeof areas, shortSide: number): number {
    if (row.length === 0) return Infinity;
    const sum = row.reduce((s, r) => s + r.area, 0);
    const maxA = Math.max(...row.map((r) => r.area));
    const minA = Math.min(...row.map((r) => r.area));
    const s2 = sum * sum;
    const w2 = shortSide * shortSide;
    return Math.max((w2 * maxA) / s2, s2 / (w2 * minA));
  }

  let row: typeof areas = [];
  for (const item of areas) {
    const shortSide = Math.min(w, h);
    const nextRow = [...row, item];
    if (row.length === 0 || worstRatio(nextRow, shortSide) <= worstRatio(row, shortSide)) {
      row = nextRow;
    } else {
      // Lay out current row
      const rowArea = row.reduce((s, r) => s + r.area, 0);
      if (w >= h) {
        const colW = h > 0 ? rowArea / h : 0;
        let curY = y;
        for (const r of row) {
          const itemH = colW > 0 ? r.area / colW : 0;
          rects.push({ node: r.node, x, y: curY, w: colW, h: itemH, color: r.color });
          curY += itemH;
        }
        x += colW;
        w = Math.max(0, w - colW);
      } else {
        const rowH = w > 0 ? rowArea / w : 0;
        let curX = x;
        for (const r of row) {
          const itemW = rowH > 0 ? r.area / rowH : 0;
          rects.push({ node: r.node, x: curX, y, w: itemW, h: rowH, color: r.color });
          curX += itemW;
        }
        y += rowH;
        h = Math.max(0, h - rowH);
      }
      row = [item];
    }
  }

  if (row.length > 0) {
    const rowArea = row.reduce((s, r) => s + r.area, 0);
    if (w >= h) {
      const colW = h > 0 ? rowArea / h : w;
      let curY = y;
      for (const r of row) {
        const itemH = colW > 0 ? r.area / colW : 0;
        rects.push({ node: r.node, x, y: curY, w: colW, h: itemH, color: r.color });
        curY += itemH;
      }
    } else {
      const rowH = w > 0 ? rowArea / w : h;
      let curX = x;
      for (const r of row) {
        const itemW = rowH > 0 ? r.area / rowH : 0;
        rects.push({ node: r.node, x: curX, y, w: itemW, h: rowH, color: r.color });
        curX += itemW;
      }
    }
  }

  return rects;
}

export const Treemap: React.FC<TreemapProps> = ({
  node,
  selectedPath,
  onSelect,
  onDrillDown,
}) => {
  const [hovered, setHovered] = useState<DiskNode | null>(null);

  const rects = useMemo(() => {
    const children = node.children ?? [];
    return computeSquarifiedLayout(children, 1000, 340);
  }, [node]);

  if (!node.children || node.children.length === 0 || rects.length === 0) {
    return (
      <div className="treemap-empty">
        No sized items inside this folder to visualize.
      </div>
    );
  }

  return (
    <div className="treemap-wrapper">
      <div className="treemap-canvas">
        {rects.map((r) => {
          const isSelected = selectedPath === r.node.path;
          const pct = node.size > 0 ? ((r.node.size / node.size) * 100).toFixed(1) : '0';
          const showText = r.w > 65 && r.h > 36;
          const showSub = r.w > 85 && r.h > 54;

          return (
            <button
              key={r.node.path}
              type="button"
              className={`treemap-tile ${isSelected ? 'selected' : ''}`}
              style={{
                left: `${(r.x / 1000) * 100}%`,
                top: `${(r.y / 340) * 100}%`,
                width: `${(r.w / 1000) * 100}%`,
                height: `${(r.h / 340) * 100}%`,
                backgroundColor: r.color,
              }}
              onClick={() => {
                if (r.node.isDirectory) {
                  onDrillDown(r.node);
                } else {
                  onSelect(r.node);
                }
              }}
              onMouseEnter={() => setHovered(r.node)}
              onMouseLeave={() => setHovered((cur) => (cur?.path === r.node.path ? null : cur))}
              title={`${r.node.name} — ${formatBytes(r.node.size)} (${pct}%)`}
            >
              {showText && (
                <div className="treemap-tile-inner">
                  <div className="treemap-tile-title">
                    {r.node.isDirectory ? <Folder size={12} /> : <File size={12} />}
                    <span>{r.node.name}</span>
                  </div>
                  {showSub && (
                    <div className="treemap-tile-meta">
                      {formatBytes(r.node.size)} · {pct}%
                    </div>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>
      <div className="treemap-statusbar">
        {hovered ? (
          <>
            <span className="mono">{hovered.path}</span>
            <span>
              <strong>{formatBytes(hovered.size)}</strong>
              {hovered.isDirectory
                ? ` · ${hovered.fileCount.toLocaleString()} files, ${hovered.folderCount.toLocaleString()} folders (click to open)`
                : ''}
            </span>
          </>
        ) : (
          <span>
            Click any folder block to open its subfolders &amp; files · Use <strong>Impact</strong> button in the table to inspect Delete Impact
          </span>
        )}
      </div>
    </div>
  );
};
