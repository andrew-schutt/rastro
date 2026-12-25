// apps/dashboard/src/heat.ts
// Board clicks → heatmap cells, kept pure and out of the component.
import type { BoardClick } from 'rastro-analysis';

/** Cells across the board. A drawing choice, not a measurement: about a fingertip on a phone. */
export const COLUMNS = 20;

export interface HeatCell {
  column: number;
  row: number;
  count: number;
}

/** The clicks on boards of one shape. */
export interface Heatmap {
  /** Width over height, to one decimal. */
  aspect: number;
  rows: number;
  /** Only cells that were clicked. */
  cells: HeatCell[];
  clicks: number;
  /** The most clicks in one cell: the top of the colour scale. */
  max: number;
}

/**
 * One heatmap per board shape, most clicked first.
 *
 * Shapes are never pooled. A game that fits its camera to the window shows a phone and a
 * desktop different framings, so 0.3 across one is not the same tile as 0.3 across the other.
 */
export function heatmaps(clicks: BoardClick[]): Heatmap[] {
  const byShape = new Map<number, BoardClick[]>();
  for (const click of clicks) {
    // Never 0, or a very tall board would have no height to divide by.
    const shape = Math.max(0.1, Math.round(click.aspect * 10) / 10);
    const same = byShape.get(shape);
    if (same === undefined) byShape.set(shape, [click]);
    else same.push(click);
  }

  return [...byShape]
    .map(([aspect, same]): Heatmap => {
      const rows = Math.max(1, Math.round(COLUMNS / aspect));
      const cells = new Map<number, HeatCell>();
      for (const { x, y } of same) {
        // A click on the far edge is exactly 1, which belongs to the last cell.
        const column = Math.min(COLUMNS - 1, Math.floor(x * COLUMNS));
        const row = Math.min(rows - 1, Math.floor(y * rows));
        const key = row * COLUMNS + column;
        const cell = cells.get(key);
        if (cell === undefined) cells.set(key, { column, row, count: 1 });
        else cell.count += 1;
      }
      const found = [...cells.values()];
      return {
        aspect,
        rows,
        cells: found,
        clicks: same.length,
        max: found.reduce((most, { count }) => Math.max(most, count), 0),
      };
    })
    .sort((a, b) => b.clicks - a.clicks || b.aspect - a.aspect);
}

/** How many colour steps styles.css has (`.heat-1` to `.heat-5`). */
export const HEAT_STEPS = 5;

/** The colour step for a count: 1 for the fewest, `HEAT_STEPS` for the busiest cell. */
export function heatStep(count: number, max: number): number {
  if (max <= 1) return 1;
  return 1 + Math.round(((count - 1) / (max - 1)) * (HEAT_STEPS - 1));
}
