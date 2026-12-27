// packages/browser/src/capture.test.ts
// `sanitizeProps` and `buildEvent` are pure, so they test without a DOM or a renderer.
import { describe, expect, it, vi } from 'vitest';
import { REDACTED, noopRedactor } from 'rastro-core';
import {
  buildEvent,
  canvasPositionOf,
  interactionMethodOf,
  sanitizeProps,
} from './capture.js';
import { createSessionState } from './session.js';

describe('sanitizeProps', () => {
  it('passes ordinary props through as attributes', () => {
    expect(sanitizeProps({ plan: 'pro', seats: 3, trial: false })).toEqual({
      plan: 'pro',
      seats: 3,
      trial: false,
    });
  });

  it('redacts an email in a string prop — the leak this closes', () => {
    expect(sanitizeProps({ owner: 'jane@x.com' })).toEqual({ owner: REDACTED });
  });

  it('redacts long digit runs in a string prop', () => {
    expect(sanitizeProps({ note: 'card 4111111111111111' })).toEqual({
      note: `card ${REDACTED}`,
    });
  });

  it('drops an object or array prop, whose strings would skip redaction', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Untyped JS can pass anything; the cast stands in for that caller.
    const props = { user: { email: 'jane@x.com' }, tags: ['jane@x.com'], plan: 'pro' } as never;

    expect(sanitizeProps(props)).toEqual({ plan: 'pro' });
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('returns an empty object for no props', () => {
    expect(sanitizeProps(undefined)).toEqual({});
  });

  it('honours a swapped-in Redactor', () => {
    expect(sanitizeProps({ owner: 'jane@x.com' }, noopRedactor)).toEqual({
      owner: 'jane@x.com',
    });
  });

  describe('reserved namespaces', () => {
    it.each(['session.id', 'url.path', 'service.name', 'ux.seq'])('drops %s', (key) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      expect(sanitizeProps({ [key]: 'hijacked' })).toEqual({});
      expect(warn).toHaveBeenCalledOnce();

      warn.mockRestore();
    });

    it('keeps app-namespaced props that merely resemble a reserved one', () => {
      expect(sanitizeProps({ sessionId: 'ok', myapp: 'ok' })).toEqual({
        sessionId: 'ok',
        myapp: 'ok',
      });
    });
  });
});

describe('buildEvent', () => {
  const state = () => createSessionState('test-app', undefined, { persist: 'none' });

  it('tokenizes the route before it reaches url.path', () => {
    const event = buildEvent(state(), {
      eventName: 'ux.click',
      fingerprint: 'id:x',
      route: '/users/john@example.com/settings',
    });

    expect(event.attributes['url.path']).toBe('/users/:id/settings');
  });

  it('redacts the accessible name', () => {
    const event = buildEvent(state(), {
      eventName: 'ux.click',
      fingerprint: 'id:x',
      route: '/',
      accessibleName: 'Delete account for jane@x.com',
    });

    expect(event.attributes['ux.accessible_name']).toBe(`Delete account for ${REDACTED}`);
  });

  it('carries custom attributes alongside the Required set', () => {
    const event = buildEvent(state(), {
      eventName: 'checkout.completed',
      fingerprint: 'id:checkout.completed',
      route: '/',
      attributes: { plan: 'pro' },
    });

    expect(event.attributes['plan']).toBe('pro');
    expect(event.attributes['ux.seq']).toBe(1);
  });

  it('never lets a custom attribute overwrite the Required set', () => {
    const event = buildEvent(state(), {
      eventName: 'evil',
      fingerprint: 'id:evil',
      route: '/',
      // sanitizeProps would have dropped this; buildEvent must not depend on that.
      attributes: { 'ux.seq': 999, 'session.id': 'hijacked' },
    });

    expect(event.attributes['ux.seq']).toBe(1);
    expect(event.attributes['session.id']).not.toBe('hijacked');
  });

  it('assigns a monotonic ux.seq per session', () => {
    const shared = state();
    const first = buildEvent(shared, { eventName: 'a', fingerprint: 'id:a', route: '/' });
    const second = buildEvent(shared, { eventName: 'b', fingerprint: 'id:b', route: '/' });

    expect(first.attributes['ux.seq']).toBe(1);
    expect(second.attributes['ux.seq']).toBe(2);
    expect(first.attributes['session.id']).toBe(second.attributes['session.id']);
  });
});

describe('interactionMethodOf', () => {
  it('classifies a mouse click', () => {
    expect(interactionMethodOf({ detail: 1, pointerType: 'mouse' })).toBe('mouse');
  });

  it('classifies a touch tap', () => {
    expect(interactionMethodOf({ detail: 1, pointerType: 'touch' })).toBe('touch');
  });

  it('classifies a pen as touch — direct manipulation, and the enum has no third option', () => {
    expect(interactionMethodOf({ detail: 1, pointerType: 'pen' })).toBe('touch');
  });

  it('classifies keyboard activation by detail === 0, NOT by pointerType', () => {
    // Enter/Space on a button produces a real click whose pointerType is empty. Reading
    // pointerType first would label every keyboard user a mouse user.
    expect(interactionMethodOf({ detail: 0, pointerType: '' })).toBe('keyboard');
  });

  it('prefers keyboard even when a pointerType is somehow present', () => {
    expect(interactionMethodOf({ detail: 0, pointerType: 'mouse' })).toBe('keyboard');
  });

  it('omits the method rather than guessing when nothing identifies it', () => {
    expect(interactionMethodOf({ detail: 1 })).toBeUndefined();
    expect(interactionMethodOf({})).toBeUndefined();
  });
});

describe('buildEvent — route change', () => {
  it('tokenizes ux.from_path like url.path', () => {
    const event = buildEvent(createSessionState('test-app', undefined, { persist: 'none' }), {
      eventName: 'ux.route_change',
      fingerprint: 'route:/users/:id',
      route: '/users/99',
      fromPath: '/orders/12345?token=secret',
    });

    expect(event.attributes['url.path']).toBe('/users/:id');
    expect(event.attributes['ux.from_path']).toBe('/orders/:id');
  });
});

describe('canvasPositionOf', () => {
  const rect = { left: 100, top: 50, width: 400, height: 200 };

  it('scales the pointer to the canvas, 0 at the top left and 1 at the bottom right', () => {
    expect(canvasPositionOf(rect, { clientX: 100, clientY: 50 })).toEqual({ x: 0, y: 0, width: 400, height: 200 });
    expect(canvasPositionOf(rect, { clientX: 500, clientY: 250 })).toMatchObject({ x: 1, y: 1 });
    expect(canvasPositionOf(rect, { clientX: 300, clientY: 100 })).toMatchObject({ x: 0.5, y: 0.25 });
  });

  it('gives the same position for the same spot on a canvas laid out at another size', () => {
    const bigger = { left: 0, top: 0, width: 1200, height: 600 };
    expect(canvasPositionOf(bigger, { clientX: 600, clientY: 150 })).toMatchObject({ x: 0.5, y: 0.25 });
  });

  it('clamps a click that rounds just outside the edge', () => {
    expect(canvasPositionOf(rect, { clientX: 99.6, clientY: 250.4 })).toMatchObject({ x: 0, y: 1 });
  });

  it('keeps four decimal places, and whole CSS pixels for the size', () => {
    const odd = { left: 0, top: 0, width: 300.4, height: 300.6 };
    expect(canvasPositionOf(odd, { clientX: 100, clientY: 100 })).toEqual({
      x: 0.3329,
      y: 0.3327,
      width: 300,
      height: 301,
    });
  });

  it('has no position on a canvas with no laid-out size', () => {
    expect(canvasPositionOf({ left: 0, top: 0, width: 0, height: 0 }, { clientX: 0, clientY: 0 })).toBeUndefined();
  });
});
