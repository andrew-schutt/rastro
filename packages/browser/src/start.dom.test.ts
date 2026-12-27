/**
 * @vitest-environment jsdom
 *
 * packages/browser/src/start.dom.test.ts
 * `start()` on a page with no framework: auto-capture, `track()`, and a clean `stop()`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Exporter, UxEvent } from 'rastro-core';
import { start, type Rastro } from './start.js';
import { toOtlpLogs } from './otlp.js';
import { buildEvent } from './capture.js';
import { createSessionState } from './session.js';

function collecting(): { exporter: Exporter; sent: UxEvent[] } {
  const sent: UxEvent[] = [];
  return { sent, exporter: { export: (batch) => void sent.push(...batch) } };
}

let running: Rastro | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  document.body.innerHTML = '';
});

describe('start', () => {
  it('captures clicks with no framework on the page, and sends them on flush', async () => {
    const { exporter, sent } = collecting();
    running = start({ app: 'plain-page', exporter });
    document.body.innerHTML = '<button>Start level</button>';
    document.querySelector('button')?.click();
    await running.flush();

    const click = sent.find((event) => event.eventName === 'ux.click');
    expect(click?.attributes['ux.fingerprint']).toContain('"Start level"');
    expect(click?.resource['service.name']).toBe('plain-page');
  });

  it('tracks a custom event under its own name, with props redacted as everywhere else', async () => {
    const { exporter, sent } = collecting();
    running = start({ app: 'plain-page', exporter, autoCapture: false });
    running.track('level.started', { level: 'gatehouse', contact: 'someone@example.com' });
    await running.flush();

    expect(sent).toHaveLength(1);
    expect(sent[0]?.eventName).toBe('level.started');
    expect(sent[0]?.attributes['ux.fingerprint']).toBe('id:level.started');
    expect(sent[0]?.attributes['session.id']).toBe(running.sessionId);
    expect(sent[0]?.attributes['level']).toBe('gatehouse');
    expect(sent[0]?.attributes['contact']).not.toContain('someone@example.com');
  });

  it('reports the session as it stands, not as it was at the start', () => {
    vi.useFakeTimers();
    try {
      running = start({ app: 'plain-page', exporter: { export: () => {} }, sessionIdleMs: 1000 });
      const first = running.sessionId;
      vi.advanceTimersByTime(1001);
      running.track('level.started');
      expect(running.sessionId).not.toBe(first);
    } finally {
      vi.useRealTimers();
    }
  });

  it('captures nothing with autoCapture off, and nothing after stop()', async () => {
    const { exporter, sent } = collecting();
    const quiet = start({ app: 'plain-page', exporter, autoCapture: false });
    document.body.innerHTML = '<button>Go</button>';
    document.querySelector('button')?.click();
    await quiet.stop();
    expect(sent).toEqual([]);

    const stopped = start({ app: 'plain-page', exporter });
    await stopped.stop();
    document.querySelector('button')?.click();
    await stopped.flush();
    expect(sent).toEqual([]);
  });
});

describe('toOtlpLogs', () => {
  it('names rastro-browser as the scope unless an adapter names itself', () => {
    const event = buildEvent(createSessionState('a'), { eventName: 'ux.click', fingerprint: 'x' });
    const scopeOf = (scope?: string) => JSON.stringify(toOtlpLogs([event], scope));
    expect(scopeOf()).toContain('"name":"rastro-browser"');
    expect(scopeOf('rastro-react')).toContain('"name":"rastro-react"');
  });
});
