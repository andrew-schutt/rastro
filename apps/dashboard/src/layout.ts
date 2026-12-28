// apps/dashboard/src/layout.ts
// Positions for the flow graph.
//
// React Flow renders nodes where you tell it to and has no opinion about where that is, so
// something has to assign coordinates. This is a layered ("Sugiyama-lite") layout: rank nodes
// by their distance from an entry point, then lay each rank out as a row.
//
// Top-to-bottom, not left-to-right. A user flow is a long chain with occasional branching, so
// its long dimension is the number of steps — and a browser window is wide but short. Laid out
// horizontally, the demo's ten-step flow shrank to an unreadable smear; vertically the same
// graph reads at full size and scrolls, which is also the funnel shape people already have in
// their heads.
//
// Deliberately hand-rolled rather than pulling in dagre or elk: it is ~40 lines, it keeps the
// dependency budget (§4.7) intact, and a flow graph that has been through §8's
// spaghetti-taming is small. Revisit if the graphs get big enough to look tangled.
import type { FlowGraph, FlowNode } from 'rastro-core';

export const NODE_WIDTH = 210;
export const NODE_HEIGHT = 40;
/**
 * Vertical distance between ranks — the direction the flow travels. Sized to leave room for
 * an edge label between two nodes without it landing on either.
 */
export const RANK_SPACING = 92;
/** Horizontal distance between siblings sharing a rank. */
export const SIBLING_SPACING = 240;

export interface PositionedNode {
  node: FlowNode;
  /** Column: distance from an entry point. */
  rank: number;
  x: number;
  y: number;
}

/**
 * Rank every node by its shortest distance from an entry point.
 *
 * Entry points are where sessions start, most common first, then nodes nothing links to. The
 * first kind is what a loop needs: once one player returns to the first screen, everything has
 * something linking to it, and the graph would hang from whichever id sorts first. Cycles are
 * handled by never re-ranking a visited node, so a loop settles at the first depth it was
 * reached at instead of spinning. Anything unreachable from a real entry point (a component
 * that only exists inside a cycle) seeds its own traversal afterwards, so no node is lost.
 */
export function rankNodes(graph: FlowGraph): Map<string, number> {
  const outgoing = new Map<string, string[]>();
  const hasIncoming = new Set<string>();

  for (const edge of graph.edges) {
    const targets = outgoing.get(edge.from);
    if (targets === undefined) outgoing.set(edge.from, [edge.to]);
    else targets.push(edge.to);

    if (edge.to !== edge.from) hasIncoming.add(edge.to); // a self-loop is not an entry barrier
  }

  const ranks = new Map<string, number>();
  const ordered = [...graph.nodes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const traverse = (start: string): void => {
    if (ranks.has(start)) return;
    ranks.set(start, 0);

    let frontier = [start];
    let depth = 0;
    while (frontier.length > 0) {
      depth += 1;
      const next: string[] = [];
      for (const id of frontier) {
        for (const target of outgoing.get(id) ?? []) {
          if (ranks.has(target)) continue; // already placed, or a cycle closing
          ranks.set(target, depth);
          next.push(target);
        }
      }
      frontier = next;
    }
  };

  // Most starts first, so an unusual start (a reload mid-flow) stays at its place in the main
  // flow instead of claiming the top row.
  const started = ordered.filter((node) => (node.starts ?? 0) > 0);
  for (const node of started.sort((a, b) => (b.starts ?? 0) - (a.starts ?? 0))) traverse(node.id);
  for (const node of ordered) {
    if (!hasIncoming.has(node.id)) traverse(node.id);
  }
  // Then anything still unplaced — nodes reachable only from inside a cycle.
  for (const node of ordered) traverse(node.id);

  return ranks;
}

/**
 * Assign coordinates. Within a rank, the busiest nodes sit nearest the centre line, so the
 * main path reads as a straight spine and the rare branches fan out either side.
 */
export function layoutGraph(graph: FlowGraph): PositionedNode[] {
  const ranks = rankNodes(graph);

  const byRank = new Map<number, FlowNode[]>();
  for (const node of graph.nodes) {
    const rank = ranks.get(node.id) ?? 0;
    const column = byRank.get(rank);
    if (column === undefined) byRank.set(rank, [node]);
    else column.push(node);
  }

  const positioned: PositionedNode[] = [];
  for (const [rank, column] of byRank) {
    // Busiest first, then by id so the result never depends on Map iteration luck.
    const sorted = [...column].sort(
      (a, b) => b.hits - a.hits || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );

    sorted.forEach((node, index) => {
      positioned.push({
        node,
        rank,
        // Centre each row on x=0, so ranks of different widths share one spine.
        x: (index - (sorted.length - 1) / 2) * SIBLING_SPACING,
        y: rank * RANK_SPACING,
      });
    });
  }

  return positioned.sort((a, b) => a.rank - b.rank || a.x - b.x);
}

/** Stroke width for an edge, scaled by how many sessions took it. */
export function edgeWidth(count: number, maxCount: number): number {
  if (maxCount <= 1) return 1.5;
  return 1 + (Math.min(count, maxCount) / maxCount) * 4;
}

/** Where an edge that does not simply go down one rank is drawn. */
export interface Route {
  /** It goes back to an earlier step, across to one level with it, or to itself. */
  loop: boolean;
  path: string;
  labelX: number;
  labelY: number;
}

type Point = [x: number, y: number];

const LANE_SPACING = 14;
/** Shallower than any lane's turn, and clear of the labels halfway down the gap. */
const DIP = 9;
const CORNER = 8;

/** A path through right-angled corners, each rounded. */
function roundedPath(points: Point[]): string {
  return points
    .map(([x, y], index) => {
      if (index === 0) return `M ${x} ${y}`;
      const before = points[index - 1];
      const after = points[index + 1];
      if (before === undefined || after === undefined) return `L ${x} ${y}`;

      const near = ([px, py]: Point): string => {
        const length = Math.hypot(px - x, py - y);
        const reach = length === 0 ? 0 : Math.min(CORNER, length / 2) / length;
        return `${x + (px - x) * reach} ${y + (py - y) * reach}`;
      };
      return `L ${near(before)} Q ${x} ${y} ${near(after)}`;
    })
    .join(' ');
}

/**
 * Routes for every edge except those going down exactly one rank, keyed by `edgeId`.
 *
 * Down one rank is a short line through the empty gap between two rows. Anything else, drawn as
 * a curve from the bottom of one box to the top of another, crosses whatever is between them. So
 * these keep to space no box uses: the gaps between rows, and a lane of their own beside the
 * rows they pass. Most are loops; a few skip down, from a second entry point into a deep row.
 */
export function routeEdges(graph: FlowGraph, positioned: PositionedNode[]): Map<string, Route> {
  const at = new Map(positioned.map((place) => [place.node.id, place]));
  const routes = new Map<string, Route>();
  const around: { id: string; from: PositionedNode; to: PositionedNode }[] = [];

  for (const edge of graph.edges) {
    const from = at.get(edge.from);
    const to = at.get(edge.to);
    if (from === undefined || to === undefined || to.rank === from.rank + 1) continue;
    const id = edgeId(edge);

    if (from === to) {
      const side = from.x + NODE_WIDTH;
      const out = side + LANE_SPACING;
      const points: Point[] = [
        [side, from.y + NODE_HEIGHT * 0.25],
        [out, from.y + NODE_HEIGHT * 0.25],
        [out, from.y + NODE_HEIGHT * 0.75],
        [side, from.y + NODE_HEIGHT * 0.75],
      ];
      routes.set(id, { loop: true, path: roundedPath(points), labelX: out, labelY: from.y - 6 });
    } else if (from.rank === to.rank) {
      // Side by side: dip under the row and come up into the other box.
      const start = from.x + NODE_WIDTH / 2;
      const end = to.x + NODE_WIDTH / 2;
      const bottom = from.y + NODE_HEIGHT;
      const dip = bottom + DIP;
      const points: Point[] = [[start, bottom], [start, dip], [end, dip], [end, bottom]];
      const labelX = (start + end) / 2;
      routes.set(id, { loop: true, path: roundedPath(points), labelX, labelY: dip });
    } else {
      around.push({ id, from, to });
    }
  }

  // Shortest first, so a short one sits inside a long one instead of crossing it.
  const reach = ({ from, to }: (typeof around)[number]): number => Math.abs(from.rank - to.rank);
  around.sort((a, b) => reach(a) - reach(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const lanes = { left: 0, right: 0 };

  for (const { id, from, to } of around) {
    const start = from.x + NODE_WIDTH / 2;
    const end = to.x + NODE_WIDTH / 2;
    // Rows are centred on x=0 by their boxes' left edges, so the middle is half a box across.
    const side = start + end < NODE_WIDTH ? 'left' : 'right';
    lanes[side] += 1;

    const loop = to.rank < from.rank;
    const passed = positioned.filter(({ rank }) =>
      loop ? rank >= to.rank && rank <= from.rank : rank > from.rank && rank < to.rank,
    );
    const lane =
      side === 'left'
        ? Math.min(...passed.map(({ x }) => x)) - lanes[side] * LANE_SPACING
        : Math.max(...passed.map(({ x }) => x)) + NODE_WIDTH + lanes[side] * LANE_SPACING;
    // Staggered, so edges sharing a gap do not merge into one line. Held within the gap.
    const inset = LANE_SPACING + ((lanes[side] - 1) % 4) * 5;
    const below = from.y + NODE_HEIGHT + inset;
    const above = to.y - inset;

    const points: Point[] = [
      [start, from.y + NODE_HEIGHT],
      [start, below],
      [lane, below],
      [lane, above],
      [end, above],
      [end, to.y],
    ];
    // On the way out rather than on the lane: lanes sit side by side, closer than a label is wide.
    const labelX = (start + lane) / 2;
    routes.set(id, { loop, path: roundedPath(points), labelX, labelY: below });
  }

  return routes;
}

export function edgeId({ from, to }: { from: string; to: string }): string {
  return `${from}->${to}`;
}

/** Choices for "only paths this many sessions took": round numbers some path here reaches. */
export function pathChoices(graph: FlowGraph): number[] {
  const most = graph.edges.reduce((max, edge) => Math.max(max, edge.count), 0);
  return [1, 2, 3, 5, 10, 20, 50, 100, 200, 500, 1000].filter((n) => n === 1 || n <= most);
}

/**
 * Only the transitions at least `minSessions` sessions made, and the nodes they join.
 *
 * Done here rather than with the collector's `minEdgeCount`, because the screen has to say how
 * much it is hiding, and a graph that arrives already pruned cannot tell it.
 */
export function commonPaths(graph: FlowGraph, minSessions: number): FlowGraph {
  if (minSessions <= 1) return graph;
  const edges = graph.edges.filter((edge) => edge.count >= minSessions);
  const joined = new Set(edges.flatMap((edge) => [edge.from, edge.to]));
  return { nodes: graph.nodes.filter((node) => joined.has(node.id)), edges };
}

/** Space left around the graph, as a share of its size. */
const PADDING = 0.12;
/** Narrower than this counts as a phone. */
const NARROW = 640;

/**
 * Where the graph opens: all of it if its text can still be read at that size, and otherwise a
 * readable slice from where most sessions start, to scroll from there.
 *
 * On a phone "readable" is full size. The wider view may shrink to 0.7, which a phone may not:
 * it made the text under 8 px.
 */
export function openingView(
  positioned: PositionedNode[],
  { width, height }: { width: number; height: number },
): { x: number; y: number; zoom: number } {
  const first = positioned
    .filter((node) => node.rank === 0)
    .reduce<PositionedNode | undefined>(
      (most, node) => ((node.node.starts ?? 0) > (most?.node.starts ?? -1) ? node : most),
      undefined,
    );
  if (first === undefined) return { x: 0, y: 0, zoom: 1 };

  const left = Math.min(...positioned.map((node) => node.x));
  const right = Math.max(...positioned.map((node) => node.x)) + NODE_WIDTH;
  const top = Math.min(...positioned.map((node) => node.y));
  const bottom = Math.max(...positioned.map((node) => node.y)) + NODE_HEIGHT;

  const across = width / ((right - left) * (1 + PADDING));
  const down = height / ((bottom - top) * (1 + PADDING));
  const smallest = width < NARROW ? 1 : 0.7;
  const zoom = Math.min(1, Math.max(smallest, Math.min(across, down)));

  // Whatever does not fit is centred on the first box across, and starts at it going down.
  const middle = across >= zoom ? (left + right) / 2 : first.x + NODE_WIDTH / 2;
  return {
    x: width / 2 - middle * zoom,
    y: down >= zoom ? height / 2 - ((top + bottom) / 2) * zoom : NODE_HEIGHT / 2 - top * zoom,
    zoom,
  };
}
