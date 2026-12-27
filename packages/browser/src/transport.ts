// packages/browser/src/transport.ts
// Batching + the flush lifecycle (docs/DESIGN.md §4.4, §19.6).
//
// This sits ABOVE the Exporter seam, generic and shared: the exporter only answers "deliver
// this batch, and in whose shape", so swapping destinations never re-opens delivery
// reliability. §4.4 is blunt about the stakes — the most valuable events (form abandonment,
// exit, drop-off) fire exactly as the page tears down, and a normal fetch is killed
// mid-flight on unload. Get this wrong and you silently lose your flagship friction data.
import type { Exporter, UxEvent } from 'rastro-core';

export interface TransportOptions {
  exporter: Exporter;
  /** Flush once the queue reaches this many events. */
  maxBatchSize?: number;
  /** Flush at least this often, in ms. */
  flushIntervalMs?: number;
}

export interface Transport {
  /** Queue one event. Flushes immediately if the batch is full. Always accepted. */
  enqueue(event: UxEvent): void;
  /** Drain the queue to the exporter. Safe to call with an empty queue. */
  flush(): Promise<void>;
  /**
   * Attach the flush timer and the page-lifecycle listeners. Idempotent, and safe to call
   * again after `stop()` — React StrictMode mounts, unmounts, and remounts every effect in
   * development, so a transport that could only be started once would go deaf after the
   * first remount.
   */
  start(): void;
  /** Detach listeners and timers, flushing whatever is left. Does not discard the queue. */
  stop(): Promise<void>;
}

export const DEFAULT_MAX_BATCH_SIZE = 20;
export const DEFAULT_FLUSH_INTERVAL_MS = 5_000;

/** Hand a batch over while the page may be going away. Never throws: another target may follow. */
export function deliverOnUnload(exporter: Exporter, batch: UxEvent[]): void {
  const failed = (error: unknown): void => console.warn('[rastro] unload export failed:', error);
  try {
    if (exporter.exportOnUnload !== undefined) exporter.exportOnUnload(batch);
    else void Promise.resolve(exporter.export(batch)).catch(failed);
  } catch (error) {
    failed(error);
  }
}

export function createTransport({
  exporter,
  maxBatchSize = DEFAULT_MAX_BATCH_SIZE,
  flushIntervalMs = DEFAULT_FLUSH_INTERVAL_MS,
}: TransportOptions): Transport {
  let queue: UxEvent[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;

  const flush = async (): Promise<void> => {
    if (queue.length === 0) return;

    // Take the whole queue before awaiting, so events arriving mid-export are not lost or
    // double-sent.
    const batch = queue;
    queue = [];

    try {
      await exporter.export(batch);
    } catch (error) {
      // TODO(§4.4): retry with backoff, and re-queue rather than drop. `ux.event_id` already
      // makes retries idempotent — the collector collapses duplicates on it — so the only
      // missing piece is the backoff schedule and a cap on queue growth while offline.
      console.warn('[rastro] export failed, dropping batch of', batch.length, error);
    }
  };

  // Set from `pagehide` until the page is shown again. No timer is sure to fire in between, so
  // whatever is queued then goes at once, such as the form abandonment capture reports from its
  // own `pagehide` listener, which runs after this one.
  let leaving = false;

  const flushOnUnload = (): void => {
    if (queue.length === 0) return;
    const batch = queue;
    queue = [];
    deliverOnUnload(exporter, batch);
  };

  const enqueue = (event: UxEvent): void => {
    queue.push(event);
    if (leaving) flushOnUnload();
    else if (queue.length >= maxBatchSize) void flush();
  };

  // The only reliable "user is leaving" signal on mobile Safari (§4.4). `pagehide` covers the
  // bfcache path that `visibilitychange` alone misses.
  const onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') flushOnUnload();
  };
  const onPageHide = (): void => {
    leaving = true;
    flushOnUnload();
  };
  const onPageShow = (): void => {
    leaving = false;
  };

  const start = (): void => {
    if (timer !== undefined) return; // already started

    timer = setInterval(() => void flush(), flushIntervalMs);

    // §4.8: guarded so an adapter is safe to load on the server, where neither exists.
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', onPageHide);
      window.addEventListener('pageshow', onPageShow);
    }
  };

  const stop = async (): Promise<void> => {
    if (timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
    }
    await flush();
  };

  return { enqueue, flush, start, stop };
}
