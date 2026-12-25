import { describe, expect, it } from 'vitest';
import { COLUMNS, HEAT_STEPS, heatmaps, heatStep } from './heat.js';

describe('heatmaps', () => {
  it('puts clicks near each other in one cell and others apart', () => {
    const [map] = heatmaps([
      { x: 0.51, y: 0.51, aspect: 2 },
      { x: 0.52, y: 0.52, aspect: 2 },
      { x: 0.1, y: 0.9, aspect: 2 },
    ]);
    expect(map).toEqual({
      aspect: 2,
      rows: 10,
      clicks: 3,
      max: 2,
      cells: [
        { column: 10, row: 5, count: 2 },
        { column: 2, row: 9, count: 1 },
      ],
    });
  });

  it('keeps a click on the far edge on the board', () => {
    expect(heatmaps([{ x: 1, y: 1, aspect: 1 }])[0]!.cells).toEqual([{ column: COLUMNS - 1, row: COLUMNS - 1, count: 1 }]);
  });

  it('never pools boards of different shapes, and lists the most clicked first', () => {
    const maps = heatmaps([
      { x: 0.5, y: 0.5, aspect: 390 / 234 },
      { x: 0.5, y: 0.5, aspect: 920 / 713 },
      { x: 0.5, y: 0.5, aspect: 921 / 713 },
    ]);
    expect(maps.map(({ aspect, clicks }) => [aspect, clicks])).toEqual([[1.3, 2], [1.7, 1]]);
  });

  it('has a size for even a sliver of a board', () => {
    expect(heatmaps([{ x: 0, y: 0, aspect: 0.001 }])[0]!.rows).toBe(COLUMNS * 10);
  });

  it('draws nothing for no clicks', () => expect(heatmaps([])).toEqual([]));
});

describe('heatStep', () => {
  it('runs from the first step to the last', () => {
    expect([heatStep(1, 9), heatStep(5, 9), heatStep(9, 9)]).toEqual([1, 3, HEAT_STEPS]);
  });
  it('is the first step when no cell was clicked twice', () => expect(heatStep(1, 1)).toBe(1));
});
