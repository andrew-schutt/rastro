// packages/react/src/otlp.test.ts
// The split into rastro-browser must not change a React app's wire output: its records still
// go out under the `rastro-react` scope.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildEvent, createSessionState } from 'rastro-browser';
import { otlpExporter, SCOPE_NAME, toOtlpLogs } from './index.js';

const event = buildEvent(createSessionState('app'), { eventName: 'ux.click', fingerprint: 'x' });
const scopeOf = (payload: unknown): unknown =>
  (payload as { resourceLogs: { scopeLogs: { scope: { name: string } }[] }[] }).resourceLogs[0]?.scopeLogs[0]?.scope.name;

afterEach(() => vi.unstubAllGlobals());

describe("rastro-react's OTLP scope", () => {
  it('is rastro-react, as before the split', () => {
    expect(SCOPE_NAME).toBe('rastro-react');
    expect(scopeOf(toOtlpLogs([event]))).toBe('rastro-react');
  });

  it('is what otlpExporter sends', async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response(null, { status: 200 })));
    vi.stubGlobal('fetch', fetch);
    await otlpExporter({ endpoint: '/v1/logs' }).export([event]);
    const init = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(scopeOf(JSON.parse(init.body as string))).toBe('rastro-react');
  });
});
