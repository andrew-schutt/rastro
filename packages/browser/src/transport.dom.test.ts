/**
 * @vitest-environment jsdom
 *
 * packages/browser/src/transport.dom.test.ts
 * What gets sent as the page goes away, and by which route.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Exporter, UxEvent } from 'rastro-core';
import { buildEvent } from './capture.js';
import { multiExporter } from './exporters/multi.js';
import { otlpExporter } from './exporters/otlp.js';
import { createSessionState } from './session.js';
import { start, type Rastro } from './start.js';
import { createTransport, type Transport } from './transport.js';

const session = createSessionState('app', undefined, { persist: 'none' });
const event = (eventName = 'ux.click'): UxEvent => buildEvent(session, { eventName, fingerprint: 'x' });
const names = (batches: UxEvent[][]): string[][] => batches.map((batch) => batch.map((e) => e.eventName));

function recording() {
  const exported: UxEvent[][] = [];
  const unloaded: UxEvent[][] = [];
  const exporter: Exporter = {
    export: (batch) => void exported.push(batch),
    exportOnUnload: (batch) => void unloaded.push(batch),
  };
  return { exporter, exported, unloaded };
}

function show(visibility: 'visible' | 'hidden'): void {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visibility);
  document.dispatchEvent(new Event('visibilitychange'));
}

let transport: Transport | undefined;
let rastro: Rastro | undefined;
afterEach(async () => {
  window.dispatchEvent(new Event('pageshow'));
  await transport?.stop();
  await rastro?.stop();
  transport = rastro = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('the transport', () => {
  it('uses the unload route when hidden or left, and the normal one otherwise', async () => {
    const { exporter, exported, unloaded } = recording();
    transport = createTransport({ exporter });
    transport.start();
    transport.enqueue(event('a'));
    await transport.flush();
    transport.enqueue(event('b'));
    show('hidden');
    transport.enqueue(event('c'));
    window.dispatchEvent(new Event('pagehide'));
    expect(names(exported)).toEqual([['a']]);
    expect(names(unloaded)).toEqual([['b'], ['c']]);
  });

  it('sends what is queued after pagehide at once, until the page is shown again', () => {
    const { exporter, unloaded } = recording();
    transport = createTransport({ exporter });
    transport.start();
    window.dispatchEvent(new Event('pagehide'));
    transport.enqueue(event('late'));
    expect(names(unloaded)).toEqual([['late']]);
    window.dispatchEvent(new Event('pageshow'));
    transport.enqueue(event('back'));
    expect(unloaded).toHaveLength(1);
  });

  it('falls back to export, and survives it failing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const send = vi.fn().mockRejectedValue(new Error('offline'));
    transport = createTransport({ exporter: { export: send } });
    transport.start();
    transport.enqueue(event());
    window.dispatchEvent(new Event('pagehide'));
    expect(send).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
  });

  it('sends a form abandoned by closing a tab that was already hidden', () => {
    const { exporter, unloaded } = recording();
    rastro = start({ app: 'app', exporter, persist: 'none' });
    document.body.innerHTML = '<form><input id="email"></form>';
    document.getElementById('email')?.focus();
    show('hidden');
    window.dispatchEvent(new Event('pagehide'));
    expect(names(unloaded)).toEqual([['ux.form_abandon']]);
  });
});

describe('otlpExporter on unload', () => {
  const beacon = vi.fn<(url: string, body: string) => boolean>();
  const fetched = vi.fn<typeof fetch>();
  beforeEach(() => {
    beacon.mockReset().mockReturnValue(true);
    fetched.mockReset().mockResolvedValue(new Response('{}'));
    vi.stubGlobal('navigator', { sendBeacon: beacon });
    vi.stubGlobal('fetch', fetched);
  });

  it('sends a beacon', () => {
    otlpExporter({ endpoint: '/v1/logs' }).exportOnUnload?.([event()]);
    expect(beacon).toHaveBeenCalledOnce();
    expect(fetched).not.toHaveBeenCalled();
  });

  it('uses fetch when the beacon is refused, or could not carry the headers', () => {
    beacon.mockReturnValue(false);
    otlpExporter({ endpoint: '/v1/logs' }).exportOnUnload?.([event()]);
    expect(fetched).toHaveBeenCalledTimes(1);
    beacon.mockClear();
    otlpExporter({ endpoint: '/v1/logs', headers: { authorization: 'x' } }).exportOnUnload?.([event()]);
    expect(beacon).not.toHaveBeenCalled();
    expect(fetched).toHaveBeenCalledTimes(2);
  });
});

it('multiExporter reaches every target on unload, past one that throws', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { exporter, unloaded } = recording();
  const plain = vi.fn();
  const broken: Exporter = {
    export: () => {},
    exportOnUnload: () => {
      throw new Error('broken');
    },
  };
  multiExporter([broken, { export: plain }, exporter]).exportOnUnload?.([event()]);
  expect(plain).toHaveBeenCalledOnce();
  expect(unloaded).toHaveLength(1);
});
