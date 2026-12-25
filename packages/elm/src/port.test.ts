// packages/elm/src/port.test.ts
// `connectPort` with a stand-in for an Elm outgoing port: what reaches `track()`, and what is
// dropped. No DOM is needed; the port is only an object with subscribe and unsubscribe.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectPort, type OutgoingPort } from './port.js';

/** An outgoing port as Elm hands it to JavaScript, with a way to send through it. */
function fakePort(): OutgoingPort & { send: (value: unknown) => void; listeners: number } {
  const callbacks = new Set<(value: unknown) => void>();
  return {
    subscribe: (callback) => void callbacks.add(callback),
    unsubscribe: (callback) => void callbacks.delete(callback),
    send: (value) => callbacks.forEach((callback) => callback(value)),
    get listeners() {
      return callbacks.size;
    },
  };
}

function setup() {
  const port = fakePort();
  const track = vi.fn();
  const disconnect = connectPort(port, { track });
  return { port, track, disconnect };
}

afterEach(() => vi.restoreAllMocks());

describe('connectPort', () => {
  it('turns each message into a track() call, name and props', () => {
    const { port, track } = setup();
    port.send({ name: 'level.won', props: { level: 'Two Roads', wave: 2 } });
    port.send({ name: 'game.paused' });

    expect(track.mock.calls).toEqual([
      ['level.won', { level: 'Two Roads', wave: 2 }],
      ['game.paused', {}],
    ]);
  });

  it('passes strings, numbers and booleans, and drops only the props that are not', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { port, track } = setup();
    port.send({ name: 'unit.ordered', props: { unit: 'Ram', lane: 1, accepted: true, at: { column: 1 }, gone: null } });

    expect(track).toHaveBeenCalledWith('unit.ordered', { unit: 'Ram', lane: 1, accepted: true });
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['not an object', 'level.won'],
    ['no name', { props: {} }],
    ['a name that is not a string', { name: 7 }],
    ['an empty name', { name: '' }],
    ['a name with a dynamic value in it', { name: 'level.Two Roads.won' }],
    ['a name with capitals', { name: 'Level.Won' }],
    ['props that are not an object', { name: 'level.won', props: ['Two Roads'] }],
  ])('drops a message with %s, and says so', (_case, message) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { port, track } = setup();
    port.send(message);

    expect(track).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledOnce();
  });

  it('stops listening when disconnected', () => {
    const { port, track, disconnect } = setup();
    expect(port.listeners).toBe(1);
    disconnect();
    port.send({ name: 'level.won' });

    expect(port.listeners).toBe(0);
    expect(track).not.toHaveBeenCalled();
  });

  it('keeps the app running when track() throws', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const port = fakePort();
    connectPort(port, {
      track: () => {
        throw new Error('exporter broke');
      },
    });

    expect(() => port.send({ name: 'level.won' })).not.toThrow();
    expect(error).toHaveBeenCalledOnce();
  });
});
