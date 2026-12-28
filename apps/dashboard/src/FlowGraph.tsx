// apps/dashboard/src/FlowGraph.tsx
// The flow graph (docs/DESIGN.md §19.4 step 5, §9) — the headline view.
//
// Thin by design: `FlowGraph` maps almost 1:1 onto React Flow's nodes/edges props, so all
// this does is translate and style. Every number on screen was computed by `buildGraph`,
// which is pure and unit-tested; nothing is derived here.
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import ReactFlow, {
  Background,
  BaseEdge,
  Controls,
  MarkerType,
  Position,
  useReactFlow,
  useStoreApi,
  type Edge,
  type EdgeProps,
  type Node,
} from 'reactflow';
import 'reactflow/dist/style.css';
import type { FlowGraph as FlowGraphData } from 'rastro-core';
import { DEFAULT_MIN_DROPOFF_RATE, labelFor, type FrictionByNode } from 'rastro-analysis';
import {
  NODE_HEIGHT,
  NODE_WIDTH,
  commonPaths,
  edgeId,
  edgeWidth,
  layoutGraph,
  openingView,
  pathChoices,
  routeEdges,
  type PositionedNode,
  type Route,
} from './layout.js';
import { formatMs } from './timeline.js';

export interface FlowGraphProps {
  graph: FlowGraphData;
  /** §10 signals, rolled up per element and ranked. */
  friction: FrictionByNode[];
}

const DROPOFF_COLOR = '#d1892f';
const FRICTION_COLOR = '#d0454c';
const SELECTED_COLOR = '#4c8dff';

/** An edge along a route worked out by `routeEdges`. */
function RoutedEdge({ data, label, markerEnd, style }: EdgeProps<Route>): ReactElement | null {
  if (data === undefined) return null;
  return (
    <BaseEdge
      path={data.path}
      labelX={data.labelX}
      labelY={data.labelY}
      label={label}
      labelShowBg
      {...(markerEnd === undefined ? {} : { markerEnd })}
      {...(style === undefined ? {} : { style })}
    />
  );
}

/** Outside the component: React Flow rebuilds every edge when this object changes. */
const EDGE_TYPES = { routed: RoutedEdge };

/**
 * Set the opening view, and set it again when the set of nodes changes.
 *
 * React Flow's own `fitView` runs only at mount. The dashboard polls, so a graph that grows
 * while you watch it grows straight off the bottom of the viewport — which is exactly what a
 * live capture of the thing showed. Keyed on the node ids rather than a render count, so
 * panning around a graph that is not changing is left alone.
 */
function OpenOnGrowth({ positioned }: { positioned: PositionedNode[] }): null {
  const { setViewport } = useReactFlow();
  const store = useStoreApi();
  const nodeKey = positioned.map(({ node }) => node.id).join('|');
  const latest = useRef(positioned);
  useEffect(() => {
    latest.current = positioned;
  }, [positioned]);

  useEffect(() => {
    // A short delay: React Flow must have measured its container first.
    const timer = setTimeout(() => setViewport(openingView(latest.current, store.getState())), 50);
    return () => clearTimeout(timer);
  }, [nodeKey, setViewport, store]);

  return null;
}

export function FlowGraph({ graph: whole, friction }: FlowGraphProps): ReactElement {
  const [minSessions, setMinSessions] = useState(1);
  const [tapped, setTapped] = useState<string | null>(null);

  const choices = pathChoices(whole);
  // Another app may have no path this common, so fall back to the nearest choice it has.
  const shownMin = Math.max(...choices.filter((choice) => choice <= minSessions));
  const graph = useMemo(() => commonPaths(whole, shownMin), [whole, shownMin]);
  // The box may have gone, with a new filter or another app.
  const selected = graph.nodes.some((node) => node.id === tapped) ? tapped : null;

  const { nodes, edges, positioned } = useMemo(() => {
    const positioned = layoutGraph(graph);
    const routes = routeEdges(graph, positioned);
    const near = new Set(
      graph.edges
        .filter((edge) => edge.from === selected || edge.to === selected)
        .flatMap((edge) => [edge.from, edge.to]),
    );
    if (selected !== null) near.add(selected);
    const frictionByFingerprint = new Map(friction.map((entry) => [entry.fingerprint, entry]));
    // An edge is amber when it LEAVES a node the friction layer flagged as high-abandonment —
    // not when its own dropoffRate clears a threshold written here. Same source, so the graph
    // and the list below it cannot disagree, and the edge inherits detectFriction's evidence
    // floor: previously a single session ending anywhere lit an edge up.
    const abandoned = new Set(
      friction
        .filter((entry) => entry.kinds.includes('high_abandonment'))
        .map((entry) => entry.fingerprint),
    );
    const maxCount = graph.edges.reduce((max, edge) => Math.max(max, edge.count), 0);
    const maxHits = graph.nodes.reduce((max, node) => Math.max(max, node.hits), 0);

    const flowNodes: Node[] = positioned.map(({ node, x, y }) => {
      const signals = frictionByFingerprint.get(node.id);

      return {
      id: node.id,
      position: { x, y },
      // The full fingerprint is the title, since the label is a display-only shortening.
      data: {
        label: (
          // A button so the keyboard can reach it. The click is handled by `onNodeClick`, which
          // covers the whole box and hears this one too.
          <button
            type="button"
            className="node"
            title={node.id}
            aria-pressed={node.id === selected}
            // Busier nodes read as heavier, so the main path is visible before reading anything.
            // On the content, not the box: a see-through box shows the lines behind it.
            style={{ opacity: maxHits === 0 ? 1 : 0.65 + 0.35 * (node.hits / maxHits) }}
          >
            <span className="node-label">{node.label}</span>
            {signals !== undefined && (
              <span
                className="node-friction"
                title={`${signals.kinds.join(', ')} — ${signals.sessions} session(s)`}
              >
                {signals.sessions}
              </span>
            )}
            <span className="node-hits">{node.hits}</span>
          </button>
        ),
      },
      style: {
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        ...(signals === undefined ? {} : { borderColor: FRICTION_COLOR, borderWidth: 2 }),
        ...(node.id === selected ? { borderColor: SELECTED_COLOR, borderWidth: 2 } : {}),
      },
      ...(selected !== null && !near.has(node.id) ? { className: 'node--far' } : {}),
      sourcePosition: Position.Bottom,
      targetPosition: Position.Top,
      };
    });

    const flowEdges: Edge[] = graph.edges.map((edge) => {
      const heavyDropoff = abandoned.has(edge.from);
      const id = edgeId(edge);
      const route = routes.get(id);
      const lit = edge.from === selected || edge.to === selected;
      // Loops stay in the background until asked for: there is one for every way back, and at
      // full strength they bury the way forward.
      const quiet = route?.loop === true && !lit;
      const color = heavyDropoff ? DROPOFF_COLOR : lit ? SELECTED_COLOR : undefined;
      const text =
        edge.medianMs === undefined
          ? `${edge.count}×`
          : `${edge.count}× · ${formatMs(edge.medianMs)}`;

      return {
        id,
        source: edge.from,
        target: edge.to,
        ...(route === undefined ? {} : { type: 'routed', data: route }),
        ...(lit || (selected === null && !quiet) ? { label: text } : {}),
        labelShowBg: true,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          // Sized in pixels, not stroke widths, so a thick edge does not get a giant head.
          markerUnits: 'userSpaceOnUse',
          width: 18,
          height: 18,
          ...(color === undefined ? {} : { color }),
        },
        style: {
          strokeWidth: quiet ? 1 : edgeWidth(edge.count, maxCount),
          opacity: selected !== null && !lit ? 0.12 : quiet ? 0.4 : 1,
          // §10's drop-off signal, shown rather than tabulated. Deliberately the ONLY
          // interpretation on this screen — the friction layer is step 6.
          ...(color === undefined ? {} : { stroke: color }),
        },
        ...(heavyDropoff ? { className: 'edge--dropoff' } : {}),
      };
    });

    return { nodes: flowNodes, edges: flowEdges, positioned };
  }, [graph, friction, selected]);

  if (whole.nodes.length === 0) {
    return <p className="note">No flow yet — interact with the demo app and it will appear.</p>;
  }

  return (
    <>
      {choices.length > 1 && (
        <p className="paths">
          <label>
            Show{' '}
            <select value={shownMin} onChange={(event) => setMinSessions(Number(event.target.value))}>
              {choices.map((choice) => (
                <option key={choice} value={choice}>
                  {choice === 1 ? 'every path' : `paths ${choice}+ sessions took`}
                </option>
              ))}
            </select>
          </label>
          {shownMin > 1 && (
            <span className="paths-hidden">
              Hidden: {whole.edges.length - graph.edges.length} of {whole.edges.length} arrows,{' '}
              {whole.nodes.length - graph.nodes.length} of {whole.nodes.length} boxes
            </span>
          )}
        </p>
      )}

      <div className="flow">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          edgeTypes={EDGE_TYPES}
          // Edges are routed around where the layout put the boxes, so the boxes stay there.
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          onNodeClick={(_event, node) => setTapped(node.id === selected ? null : node.id)}
          onPaneClick={() => setTapped(null)}
          // `openingView` never opens on text too small to read. Controls has a fit-to-view button
          // for the whole shape, which may.
          minZoom={0.15}
          proOptions={{ hideAttribution: true }}
        >
          <OpenOnGrowth positioned={positioned} />
          <Background gap={20} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>

      <p className="legend">
        Tap a box to see only its arrows. Edge label is <strong>sessions × median dwell</strong>;
        thickness scales with sessions. Faint lines go back to an earlier step, or repeat one. A
        click and the app event it caused count as one step.
        An amber edge leaves a node where at least{' '}
        {Math.round(DEFAULT_MIN_DROPOFF_RATE * 100)}% of sessions ended, not counting sessions that
        ended by submitting a form. A red outline marks
        friction (§10), with the count of sessions affected.
      </p>

      {friction.length > 0 && (
        <section className="friction">
          <h2>Friction</h2>
          {/* §11: rank, and surface only the top few. 47 signals a week and nobody reads any. */}
          <ol>
            {friction.slice(0, 5).map((entry) => (
              <li key={entry.fingerprint}>
                <span className="friction-kind">{entry.kinds.join(' + ')}</span>
                <code title={entry.fingerprint}>{labelFor(entry.fingerprint)}</code>
                <span className="friction-detail">
                  {entry.sessions} session{entry.sessions === 1 ? '' : 's'} ·{' '}
                  {entry.kinds[0] === 'rage_click'
                    ? `up to ${entry.maxMagnitude} clicks`
                    : `${entry.maxMagnitude}% dropped off here`}
                </span>
              </li>
            ))}
          </ol>
          {/* §12: correlation is not causation, and this must never read as a diagnosis. */}
          <p className="note">
            These patterns <em>may</em> indicate friction. A rage click can equally be a slow
            network or an unresponsive handler; an exit point can be where the task legitimately
            finishes.
          </p>
        </section>
      )}
    </>
  );
}
