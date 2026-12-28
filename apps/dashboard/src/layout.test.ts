// apps/dashboard/src/layout.test.ts
import { describe, expect, it } from 'vitest';
import type { FlowEdge, FlowGraph, FlowNode } from 'rastro-core';
import {
  NODE_HEIGHT,
  NODE_WIDTH,
  RANK_SPACING,
  commonPaths,
  edgeWidth,
  layoutGraph,
  openingView,
  pathChoices,
  rankNodes,
  routeEdges,
} from './layout.js';

const node = (id: string, hits = 1): FlowNode => ({ id, label: id, hits });
const edge = (from: string, to: string): FlowEdge => ({
  from,
  to,
  count: 1,
  medianMs: 0,
  dropoffRate: 0,
});

const graphOf = (nodes: FlowNode[], edges: FlowEdge[]): FlowGraph => ({ nodes, edges });

describe('rankNodes', () => {
  it('puts an entry point at rank 0 and ranks by distance from it', () => {
    const ranks = rankNodes(
      graphOf([node('A'), node('B'), node('C')], [edge('A', 'B'), edge('B', 'C')]),
    );

    expect([...ranks]).toEqual([
      ['A', 0],
      ['B', 1],
      ['C', 2],
    ]);
  });

  it('puts parallel branches at the same rank', () => {
    const ranks = rankNodes(
      graphOf([node('A'), node('B'), node('C')], [edge('A', 'B'), edge('A', 'C')]),
    );

    expect(ranks.get('B')).toBe(1);
    expect(ranks.get('C')).toBe(1);
  });

  it('ranks a node by its SHORTEST path, so a detour does not push it right', () => {
    const ranks = rankNodes(
      graphOf(
        [node('A'), node('B'), node('C'), node('D')],
        [edge('A', 'D'), edge('A', 'B'), edge('B', 'C'), edge('C', 'D')],
      ),
    );

    expect(ranks.get('D')).toBe(1);
  });

  // A user going back to a previous screen is a cycle, and cycles are the normal case.
  it('terminates on a cycle', () => {
    const ranks = rankNodes(
      graphOf([node('A'), node('B')], [edge('A', 'B'), edge('B', 'A')]),
    );

    expect(ranks.get('A')).toBe(0);
    expect(ranks.get('B')).toBe(1);
  });

  it('terminates on a self-loop, and does not treat it as an incoming edge', () => {
    const ranks = rankNodes(graphOf([node('A'), node('B')], [edge('A', 'A'), edge('A', 'B')]));

    // A still counts as an entry point despite pointing at itself.
    expect(ranks.get('A')).toBe(0);
    expect(ranks.get('B')).toBe(1);
  });

  it('places every node even when the graph is entirely a cycle', () => {
    const ranks = rankNodes(
      graphOf([node('A'), node('B'), node('C')], [edge('A', 'B'), edge('B', 'C'), edge('C', 'A')]),
    );

    expect(ranks.size).toBe(3);
  });

  // One player going back to the first screen leaves nothing without an incoming edge.
  it('starts a loop where sessions start, not at the id that sorts first', () => {
    const ranks = rankNodes(
      graphOf(
        [node('A'), { ...node('B'), starts: 1 }, { ...node('Z'), starts: 9 }],
        [edge('Z', 'A'), edge('A', 'B'), edge('B', 'Z')],
      ),
    );

    expect([ranks.get('Z'), ranks.get('A'), ranks.get('B')]).toEqual([0, 1, 2]);
  });

  it('places disconnected components', () => {
    const ranks = rankNodes(
      graphOf([node('A'), node('B'), node('X'), node('Y')], [edge('A', 'B'), edge('X', 'Y')]),
    );

    expect(ranks.get('A')).toBe(0);
    expect(ranks.get('X')).toBe(0);
    expect(ranks.size).toBe(4);
  });

  it('places an isolated node with no edges at all', () => {
    expect(rankNodes(graphOf([node('A')], []))).toEqual(new Map([['A', 0]]));
  });

  it('handles an empty graph', () => {
    expect(rankNodes(graphOf([], []))).toEqual(new Map());
  });
});

describe('layoutGraph', () => {
  it('spaces ranks vertically — the direction the flow travels', () => {
    const positioned = layoutGraph(graphOf([node('A'), node('B')], [edge('A', 'B')]));

    expect(positioned.map((p) => p.y)).toEqual([0, RANK_SPACING]);
  });

  it('centres a rank on x=0 so ranks of different widths share one spine', () => {
    const positioned = layoutGraph(
      graphOf([node('A'), node('B'), node('C')], [edge('A', 'B'), edge('A', 'C')]),
    );
    const rankOne = positioned.filter((p) => p.rank === 1).map((p) => p.x);

    expect(rankOne.reduce((sum, x) => sum + x, 0)).toBe(0);
  });

  it('puts a single node in a rank on the centre line', () => {
    const positioned = layoutGraph(graphOf([node('A'), node('B')], [edge('A', 'B')]));

    expect(positioned.map((p) => p.x)).toEqual([0, 0]);
  });

  it('gives every node a position exactly once', () => {
    const positioned = layoutGraph(
      graphOf([node('A'), node('B'), node('C')], [edge('A', 'B'), edge('B', 'C')]),
    );

    expect(positioned).toHaveLength(3);
    expect(new Set(positioned.map((p) => p.node.id)).size).toBe(3);
  });

  it('never overlaps two nodes in the same rank', () => {
    const positioned = layoutGraph(
      graphOf(
        [node('A'), node('B'), node('C'), node('D')],
        [edge('A', 'B'), edge('A', 'C'), edge('A', 'D')],
      ),
    );
    const xs = positioned.filter((p) => p.rank === 1).map((p) => p.x);

    expect(new Set(xs).size).toBe(xs.length);
  });

  it('puts the busiest node of a rank nearest the centre line', () => {
    const positioned = layoutGraph(
      graphOf(
        [node('A'), node('quiet', 1), node('busy', 99)],
        [edge('A', 'quiet'), edge('A', 'busy')],
      ),
    );
    const busy = positioned.find((p) => p.node.id === 'busy');
    const quiet = positioned.find((p) => p.node.id === 'quiet');

    expect(Math.abs(busy?.x ?? 0)).toBeLessThanOrEqual(Math.abs(quiet?.x ?? 0));
  });

  it('is deterministic regardless of input node order', () => {
    const nodes = [node('A'), node('B'), node('C')];
    const edges = [edge('A', 'B'), edge('A', 'C')];

    expect(layoutGraph(graphOf(nodes, edges))).toEqual(
      layoutGraph(graphOf([...nodes].reverse(), [...edges].reverse())),
    );
  });

  it('handles an empty graph', () => {
    expect(layoutGraph(graphOf([], []))).toEqual([]);
  });
});

describe('edgeWidth', () => {
  it('scales with share of the busiest edge', () => {
    expect(edgeWidth(1, 10)).toBeLessThan(edgeWidth(9, 10));
  });

  it('gives the busiest edge the maximum width', () => {
    expect(edgeWidth(10, 10)).toBeCloseTo(5);
  });

  it('falls back to a fixed width when every edge is equally rare', () => {
    expect(edgeWidth(1, 1)).toBe(1.5);
  });

  it('never exceeds the maximum, even if a count somehow exceeds the max', () => {
    expect(edgeWidth(50, 10)).toBeCloseTo(5);
  });
});

describe('routeEdges', () => {
  const routed = (graph: FlowGraph) => {
    const positioned = layoutGraph(graph);
    return { positioned, routes: routeEdges(graph, positioned) };
  };
  /** Every coordinate a path visits, corners included. */
  const pointsOf = (path: string): [number, number][] => {
    const pairs = path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g);
    return [...pairs].map(([, x, y]) => [Number(x), Number(y)]);
  };
  /** A box a path passes through. Its segments are all straight across, straight up, or corners. */
  const crossed = ({ positioned, routes }: ReturnType<typeof routed>): string[] =>
    [...routes].flatMap(([id, { path }]) => {
      const points = pointsOf(path);
      return positioned
        .filter(({ x, y }) =>
          points.slice(1).some(([bx, by], index) => {
            const [ax, ay] = points[index] ?? [bx, by];
            return (
              Math.max(ax, bx) > x &&
              Math.min(ax, bx) < x + NODE_WIDTH &&
              Math.max(ay, by) > y &&
              Math.min(ay, by) < y + NODE_HEIGHT
            );
          }),
        )
        .map(({ node: { id: box } }) => `${id} crosses ${box}`);
    });

  // A game: pick, deploy, repeat, restart, with side branches at every row.
  const loops = graphOf(
    [
      { ...node('start'), starts: 5 },
      ...['pick', 'deploy', 'pause', 'fight', 'speed', 'lost', 'restart'].map((id) => node(id)),
      { ...node('reload'), starts: 1 },
    ],
    [
      edge('start', 'pick'),
      edge('start', 'pause'),
      edge('pick', 'deploy'),
      edge('pause', 'speed'),
      edge('deploy', 'fight'),
      edge('deploy', 'deploy'),
      edge('deploy', 'pick'),
      edge('deploy', 'speed'),
      edge('fight', 'lost'),
      edge('fight', 'pause'),
      edge('lost', 'restart'),
      edge('restart', 'pick'),
      edge('restart', 'start'),
      edge('reload', 'fight'),
    ],
  );

  it('routes every edge that does not go down one rank, and no other', () => {
    expect([...routed(loops).routes.keys()].sort()).toEqual([
      'deploy->deploy',
      'deploy->pick',
      'deploy->speed',
      'fight->pause',
      'reload->fight',
      'restart->pick',
      'restart->start',
    ]);
  });

  it('calls everything but a skip down a loop', () => {
    const { routes } = routed(loops);

    expect([...routes].filter(([, { loop }]) => !loop).map(([id]) => id)).toEqual(['reload->fight']);
  });

  it('never runs an edge through a box', () => {
    expect(crossed(routed(loops))).toEqual([]);
  });

  it('gives loops up the same side their own lanes', () => {
    const { routes } = routed(
      graphOf(
        [node('A'), node('B'), node('C')],
        [edge('A', 'B'), edge('B', 'C'), edge('C', 'A'), edge('B', 'A')],
      ),
    );

    const outermost = (id: string) =>
      Math.max(...pointsOf(routes.get(id)?.path ?? '').map(([x]) => x));
    expect(outermost('C->A')).toBeGreaterThan(outermost('B->A'));
  });

  it('starts at the box it leaves and ends at the box it enters', () => {
    const { positioned, routes } = routed(
      graphOf([node('A'), node('B')], [edge('A', 'B'), edge('B', 'A')]),
    );
    const [a, b] = positioned;
    const points = pointsOf(routes.get('B->A')?.path ?? '');

    expect(points.at(0)).toEqual([(b?.x ?? 0) + NODE_WIDTH / 2, (b?.y ?? 0) + NODE_HEIGHT]);
    expect(points.at(-1)).toEqual([(a?.x ?? 0) + NODE_WIDTH / 2, a?.y]);
  });
});

describe('commonPaths', () => {
  const graph = graphOf(
    [node('A'), node('B'), node('C')],
    [{ ...edge('A', 'B'), count: 3 }, edge('B', 'C')],
  );

  it('changes nothing at 1', () => {
    expect(commonPaths(graph, 1)).toBe(graph);
  });

  it('drops rarer paths and the boxes only they reached', () => {
    const common = commonPaths(graph, 2);

    expect(common.edges.map(({ to }) => to)).toEqual(['B']);
    expect(common.nodes.map(({ id }) => id)).toEqual(['A', 'B']);
  });

  it('offers only choices that leave something on screen', () => {
    expect(pathChoices(graph)).toEqual([1, 2, 3]);
    for (const choice of pathChoices(graph)) {
      expect(commonPaths(graph, choice).edges.length).toBeGreaterThan(0);
    }
  });

  it('offers no choice when every path is a single session', () => {
    expect(pathChoices(graphOf([node('A')], []))).toEqual([1]);
  });
});

describe('openingView', () => {
  const chain = (length: number): FlowGraph => {
    const ids = Array.from({ length }, (_, index) => `n${index}`);
    return graphOf(
      ids.map((id) => node(id)),
      ids.slice(1).map((id, index) => edge(`n${index}`, id)),
    );
  };
  const phone = { width: 390, height: 570 };
  const desktop = { width: 1200, height: 600 };

  it('shows the whole graph, centred, when it fits', () => {
    const view = openingView(layoutGraph(chain(2)), desktop);

    expect(view.zoom).toBe(1);
    expect(view.x + (NODE_WIDTH / 2) * view.zoom).toBeCloseTo(600);
    expect(view.y + ((RANK_SPACING + NODE_HEIGHT) / 2) * view.zoom).toBeCloseTo(300);
  });

  it('never shrinks the text on a phone, however big the graph is', () => {
    expect(openingView(layoutGraph(chain(30)), phone).zoom).toBe(1);
    expect(openingView(layoutGraph(chain(30)), desktop).zoom).toBe(0.7);
  });

  it('starts at the top of a graph too tall to show, not in the middle of it', () => {
    const { y } = openingView(layoutGraph(chain(30)), phone);

    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(NODE_HEIGHT);
  });

  it('opens on the box where most sessions start when the graph is too wide to show', () => {
    const positioned = layoutGraph(
      graphOf([{ ...node('rare', 9), starts: 1 }, { ...node('usual'), starts: 8 }, node('c')], []),
    );
    const usual = positioned.find((one) => one.node.id === 'usual');
    const { x, zoom } = openingView(positioned, phone);

    expect(x + ((usual?.x ?? NaN) + NODE_WIDTH / 2) * zoom).toBeCloseTo(phone.width / 2);
  });

  it('has a view for an empty graph', () => {
    expect(openingView([], phone)).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});
