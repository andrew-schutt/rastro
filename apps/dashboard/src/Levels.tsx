// apps/dashboard/src/Levels.tsx
// What happened on each level (docs/ROADMAP.md phase 5): how attempts ended, where the board
// was clicked, and what players did just before they stopped.
//
// Counts, not rates. Until there are real players, a level has a handful of attempts, and "50%
// quit" of two reads as a finding when it is one person closing a tab.
import { useState, type ReactElement } from 'react';
import type { AttemptEvent, LevelAttempt, LevelReport, LevelSummary } from 'rastro-analysis';
import { COLUMNS, heatmaps, heatStep, type Heatmap } from './heat.js';
import { formatMs } from './timeline.js';

export interface LevelsProps {
  report: LevelReport;
  onOpenSession: (sessionId: string) => void;
}

export function Levels({ report, onOpenSession }: LevelsProps): ReactElement {
  const [selected, setSelected] = useState<string | null>(null);
  const { levels, unplacedBoardClicks } = report;
  // The first is the level most stopped at, which is the one worth opening on.
  const shown = levels.find(({ level }) => level === selected) ?? levels[0];

  if (shown === undefined) {
    return (
      <p className="note">
        No levels. This app has sent no <code>level.*</code> events, or none yet.
      </p>
    );
  }

  return (
    <section className="levels">
      <table>
        <thead>
          <tr>
            <th>level</th>
            <th>sessions</th>
            <th>attempts</th>
            <th>won</th>
            <th>lost</th>
            <th>quit</th>
            <th>restarted</th>
            <th title="The session's events stop mid-level: a closed tab, a reload, or still playing">unfinished</th>
            <th title="Median, by the clock: pauses and time in other tabs count">time to win</th>
          </tr>
        </thead>
        <tbody>
          {levels.map((level) => (
            <tr key={level.level} className={level === shown ? 'level--shown' : undefined}>
              <td>
                <button type="button" aria-pressed={level === shown} onClick={() => setSelected(level.level)}>
                  {level.level}
                </button>
              </td>
              <td>{level.sessions}</td>
              <td>{level.attempts}</td>
              <td>{level.won}</td>
              <td>{level.lost}</td>
              <td>{level.quit}</td>
              <td>{level.restarted}</td>
              <td>{level.unfinished}</td>
              <td>{level.medianTimeToWinMs === undefined ? '—' : formatMs(level.medianTimeToWinMs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">
        Most stopped at first. “Unfinished” means the events stop mid-level: a closed tab, a reload, or
        someone still playing.
        {unplacedBoardClicks > 0 && ` ${unplacedBoardClicks} board clicks came outside any level.`}
      </p>

      <BoardHeat level={shown} />
      <Stopped attempts={shown.stopped} onOpenSession={onOpenSession} />
    </section>
  );
}

function BoardHeat({ level }: { level: LevelSummary }): ReactElement {
  const maps = heatmaps(level.boardClicks);
  return (
    <section>
      <h2>Where the board was clicked: {level.level}</h2>
      {maps.length === 0 ? (
        <p className="note">No clicks on the board.</p>
      ) : (
        <div className="heatmaps">
          {maps.map((map) => (
            <HeatFigure key={map.aspect} map={map} />
          ))}
        </div>
      )}
      {maps.length > 1 && (
        <p className="note">
          One per board shape: a different shape frames the level differently, so positions do not compare.
        </p>
      )}
    </section>
  );
}

function HeatFigure({ map }: { map: Heatmap }): ReactElement {
  const clicks = `${map.clicks} click${map.clicks === 1 ? '' : 's'}`;
  return (
    <figure className="heat">
      <svg viewBox={`0 0 ${COLUMNS} ${map.rows}`} role="img" aria-label={`${clicks} on a board ${map.aspect} times as wide as tall`}>
        <rect className="heat-board" width={COLUMNS} height={map.rows} />
        {map.cells.map(({ column, row, count }) => (
          <rect key={`${column},${row}`} className={`heat-${heatStep(count, map.max)}`} x={column + 0.05} y={row + 0.05} width={0.9} height={0.9}>
            <title>{`${count} click${count === 1 ? '' : 's'}`}</title>
          </rect>
        ))}
      </svg>
      <figcaption>
        {clicks} · {map.aspect}:1 · busiest spot {map.max}
      </figcaption>
    </figure>
  );
}

function Stopped({ attempts, onOpenSession }: { attempts: LevelAttempt[]; onOpenSession: (sessionId: string) => void }): ReactElement {
  return (
    <section>
      <h2>Just before players stopped</h2>
      {attempts.length === 0 ? (
        <p className="note">Nobody quit this level or left it unfinished.</p>
      ) : (
        <ol className="stopped">
          {attempts.map((attempt) => (
            <li key={`${attempt.sessionId}-${attempt.seq}`}>
              <div>
                <strong>{attempt.outcome}</strong>
                {attempt.stage !== undefined && ` · ${attempt.stage}`}
                {attempt.durationMs !== undefined && ` · after ${formatMs(attempt.durationMs)}`}{' '}
                <button type="button" onClick={() => onOpenSession(attempt.sessionId)}>
                  {attempt.sessionId.slice(0, 8)}
                </button>
              </div>
              <div className="stopped-events">{attempt.lastEvents.map(describe).join(' → ')}</div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function describe(event: AttemptEvent): string {
  const details = Object.entries(event.props).map(([key, value]) => `${key} ${String(value)}`);
  const label = event.eventName === 'ux.click' ? `click “${event.label}”` : event.label;
  return details.length === 0 ? label : `${label} (${details.join(', ')})`;
}
