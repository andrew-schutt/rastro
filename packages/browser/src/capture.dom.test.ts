/**
 * @vitest-environment jsdom
 *
 * packages/browser/src/capture.dom.test.ts
 * The DOM wiring of startCapture: listener registration, target resolution, and the
 * interaction between clicks, focus, and the form lifecycle. The pure logic these sit on top
 * of is tested without a DOM in capture.test.ts, dwell.test.ts, and forms.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UxEvent } from 'rastro-core';
import { startCapture } from './capture.js';
import { createSessionState } from './session.js';

/** A click carrying a pointerType, which jsdom has no PointerEvent to provide. */
function pointerClick(element: Element, pointerType = 'mouse'): void {
  const event = new MouseEvent('click', { bubbles: true, detail: 1 });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  element.dispatchEvent(event);
}

/** Enter/Space on a control: a real click whose detail is 0 and pointerType is empty. */
function keyboardClick(element: Element): void {
  element.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
}

describe('startCapture', () => {
  let events: UxEvent[];
  let stop: () => void;

  const names = (): string[] => events.map((event) => event.eventName);
  const last = (): UxEvent => {
    const event = events.at(-1);
    if (event === undefined) throw new Error('no events captured');
    return event;
  };

  const el = (id: string): Element => {
    const found = document.getElementById(id);
    if (found === null) throw new Error(`missing #${id}`);
    return found;
  };

  beforeEach(() => {
    history.replaceState({}, '', '/');
    document.body.innerHTML = `
      <nav><button id="nav-orders" type="button">Orders</button></nav>
      <button id="save"><span id="label">Save</span></button>
      <div id="inert">just text</div>
      <div id="tagged" data-telemetry-id="custom-widget">widget</div>
      <form id="settings">
        <input id="email" name="email" />
        <button id="submit" type="submit">Submit</button>
      </form>
    `;
    // jsdom has no navigation, so an unprevented submit logs a "not implemented" error.
    // Real apps preventDefault here too — the demo app does.
    el('settings').addEventListener('submit', (event) => event.preventDefault());

    events = [];
    stop = startCapture({
      state: createSessionState('test-app', undefined, { persist: 'none' }),
      onEvent: (event) => events.push(event),
    });
  });

  afterEach(() => stop());

  describe('ux.click', () => {
    it('captures a click on a button', () => {
      pointerClick(el('save'));

      expect(names()).toEqual(['ux.click']);
      expect(last().attributes['ux.interaction.method']).toBe('mouse');
    });

    it('resolves a click on an inner span up to the button', () => {
      // A click almost always lands on a child, not the control itself.
      pointerClick(el('label'));

      // No React render here, so the chain degrades; the role and name are real.
      expect(last().attributes['ux.fingerprint']).toBe('unknown|button|"Save"');
    });

    it('drops a click on inert background', () => {
      pointerClick(el('inert'));

      expect(events).toHaveLength(0);
    });

    it('captures a click on a non-interactive element carrying data-telemetry-id', () => {
      pointerClick(el('tagged'));

      expect(last().attributes['ux.fingerprint']).toBe('id:custom-widget');
    });

    it('classifies keyboard activation as keyboard, not mouse', () => {
      keyboardClick(el('save'));

      expect(last().attributes['ux.interaction.method']).toBe('keyboard');
    });

    it('classifies a touch tap', () => {
      pointerClick(el('save'), 'touch');

      expect(last().attributes['ux.interaction.method']).toBe('touch');
    });

    describe('on a canvas', () => {
      /** A canvas laid out at 400×200 from (100, 50), which jsdom cannot lay out itself. */
      function board(): HTMLCanvasElement {
        const canvas = document.createElement('canvas');
        canvas.id = 'board';
        canvas.getBoundingClientRect = () => new DOMRect(100, 50, 400, 200);
        document.body.append(canvas);
        return canvas;
      }

      function clickAt(element: Element, clientX: number, clientY: number): void {
        const event = new MouseEvent('click', { bubbles: true, detail: 1, clientX, clientY });
        Object.defineProperty(event, 'pointerType', { value: 'mouse' });
        element.dispatchEvent(event);
      }

      it('captures a click on a canvas, which is not otherwise an interactive element', () => {
        clickAt(board(), 200, 100);

        expect(names()).toEqual(['ux.click']);
        expect(last().attributes['ux.fingerprint']).toBe('unknown|canvas');
      });

      it('records where on the canvas, scaled 0–1, and its size on the page', () => {
        clickAt(board(), 200, 100);

        expect(last().attributes).toMatchObject({
          'ux.canvas.x': 0.25,
          'ux.canvas.y': 0.25,
          'ux.canvas.width': 400,
          'ux.canvas.height': 200,
        });
      });

      it('records no position for a keyboard activation, which has none', () => {
        const canvas = board();
        canvas.tabIndex = 0;
        keyboardClick(canvas);

        expect(last().attributes['ux.interaction.method']).toBe('keyboard');
        expect(last().attributes['ux.canvas.x']).toBeUndefined();
      });

      it('leaves clicks on other elements without a position', () => {
        board();
        clickAt(el('save'), 200, 100);

        expect(last().attributes['ux.canvas.x']).toBeUndefined();
      });
    });

    it('assigns a monotonic ux.seq across every event type', () => {
      pointerClick(el('save'));
      history.pushState({}, '', '/orders');
      pointerClick(el('save'));

      expect(events.map((event) => event.attributes['ux.seq'])).toEqual([1, 2, 3]);
    });
  });

  describe('ux.route_change', () => {
    it('fires on pushState, carrying ux.from_path', () => {
      history.pushState({}, '', '/users/42/settings');

      expect(names()).toEqual(['ux.route_change']);
      expect(last().attributes['url.path']).toBe('/users/:id/settings');
      expect(last().attributes['ux.from_path']).toBe('/');
    });

    it('does not fire when the path did not actually change', () => {
      // A replaceState that only swaps query state should not read as navigation.
      history.replaceState({}, '', '/');

      expect(events).toHaveLength(0);
    });
  });

  describe('forms', () => {
    it('emits ux.form_submit after focus entered the form', () => {
      el('email').dispatchEvent(new Event('focusin', { bubbles: true }));
      el('settings').dispatchEvent(new Event('submit', { bubbles: true }));

      expect(names()).toEqual(['ux.form_submit']);
      // A container takes no name from its own text, so the form's identity does not move
      // when the copy inside it changes.
      expect(last().attributes['ux.fingerprint']).toBe('unknown|form');
    });

    it('emits ux.form_abandon when a click lands outside the form', () => {
      el('email').dispatchEvent(new Event('focusin', { bubbles: true }));
      pointerClick(el('nav-orders'));

      // The abandon is emitted before the click that caused it.
      expect(names()).toEqual(['ux.form_abandon', 'ux.click']);
    });

    it('does NOT emit a false abandon when clicking submit inside the form', () => {
      // Clicking a submit button fires the form's own submit event, exactly as a browser
      // does — so this is the real sequence, and the one a focusout-based rule got wrong by
      // emitting an abandon between the click and the submit.
      el('email').dispatchEvent(new Event('focusin', { bubbles: true }));
      pointerClick(el('submit'));

      expect(names()).toEqual(['ux.click', 'ux.form_submit']);
    });

    it('abandons a half-filled form on navigation', () => {
      el('email').dispatchEvent(new Event('focusin', { bubbles: true }));
      history.pushState({}, '', '/orders');

      expect(names()).toEqual(['ux.form_abandon', 'ux.route_change']);
    });

    it('abandons a half-filled form on pagehide — the §4.4 signal', () => {
      el('email').dispatchEvent(new Event('focusin', { bubbles: true }));
      window.dispatchEvent(new Event('pagehide'));

      expect(names()).toEqual(['ux.form_abandon']);
    });

    describe('timing', () => {
      let nowMs: number;

      // Restart capture on a clock the test drives, so dwell is exact rather than ~0.
      beforeEach(() => {
        stop();
        nowMs = 0;
        vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
        stop = startCapture({
          state: createSessionState('test-app', undefined, { persist: 'none' }),
          onEvent: (event) => events.push(event),
        });
      });

      afterEach(() => vi.restoreAllMocks());

      const attributesOf = (eventName: string) =>
        events.find((event) => event.eventName === eventName)?.attributes;

      it('puts time-to-complete in ux.form.active_ms and the gap in ux.active_ms', () => {
        nowMs = 1_000;
        pointerClick(el('save'));
        nowMs = 1_500;
        el('email').dispatchEvent(new Event('focusin', { bubbles: true }));
        nowMs = 4_000;
        el('settings').dispatchEvent(new Event('submit', { bubbles: true }));

        // 2.5s from focus to submit, and 3s since the click: two different durations. Before
        // 0.4 the 2.5s rode in ux.active_ms and consumers summed it as a gap.
        expect(attributesOf('ux.form_submit')?.['ux.form.active_ms']).toBe(2_500);
        expect(attributesOf('ux.form_submit')?.['ux.active_ms']).toBe(3_000);
      });

      it('gives an abandon the gap too, and the click that caused it none', () => {
        el('email').dispatchEvent(new Event('focusin', { bubbles: true }));
        nowMs = 6_500;
        pointerClick(el('nav-orders'));

        expect(attributesOf('ux.form_abandon')?.['ux.form.active_ms']).toBe(6_500);
        expect(attributesOf('ux.form_abandon')?.['ux.active_ms']).toBe(6_500);
        // The hesitation is counted once, on the abandon — not again on the click.
        expect(attributesOf('ux.click')?.['ux.active_ms']).toBe(0);
      });

      it('omits ux.form.active_ms, but not ux.active_ms, when focus was never seen', () => {
        nowMs = 2_000;
        el('settings').dispatchEvent(new Event('submit', { bubbles: true }));

        expect(names()).toEqual(['ux.form_submit']);
        expect(attributesOf('ux.form_submit')).not.toHaveProperty('ux.form.active_ms');
        expect(attributesOf('ux.form_submit')?.['ux.active_ms']).toBe(2_000);
      });
    });
  });

  describe('teardown', () => {
    it('stops capturing after the returned function is called', () => {
      stop();

      pointerClick(el('save'));
      history.pushState({}, '', '/gone');
      window.dispatchEvent(new Event('pagehide'));

      expect(events).toHaveLength(0);
    });
  });
});
