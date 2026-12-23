import type { ExecutorContext } from './node-executor';

/**
 * How long mock mode takes. A mock reply is ready at once, but a run that is
 * over in one frame shows nothing of what a run looks like: no running
 * outline, no reply arriving in the console.
 */
export interface MockPacing {
  /** Before a mock agent's reply starts to appear */
  thinkMs: number;
  /** The longest a reply takes to type out; a short reply takes less */
  streamMs: number;
  /** Between two steps of a reply being typed out */
  tickMs: number;
  /** A mock LLM judge on a router or loop */
  judgeMs: number;
}

export const DEFAULT_MOCK_PACING: MockPacing = { thinkMs: 600, streamMs: 1800, tickMs: 40, judgeMs: 500 };

/** Typing speed until the cap is reached */
const MS_PER_CHARACTER = 8;

let pacing: MockPacing = { ...DEFAULT_MOCK_PACING };

export function getMockPacing(): MockPacing {
  return pacing;
}

/** Changes the given settings and keeps the rest. Unit tests turn the waits off (`tests/setup.ts`) */
export function setMockPacing(change: Partial<MockPacing>): void {
  pacing = { ...pacing, ...change };
}

/** How long a reply takes to appear once it has started */
export function typingMs(text: string, { streamMs }: MockPacing): number {
  return Math.min(streamMs, text.length * MS_PER_CHARACTER);
}

/**
 * The reply as it grows in the console, one entry per tick, whole words at a
 * time. The last entry is the whole reply.
 */
export function typingFrames(text: string, settings: MockPacing): string[] {
  const words = text.match(/\S+\s*|\s+/g) ?? [];
  const steps = Math.min(words.length, Math.floor(typingMs(text, settings) / Math.max(1, settings.tickMs)));
  if (steps <= 1) return [text];
  const frames: string[] = [];
  for (let step = 1; step <= steps; step++) {
    frames.push(words.slice(0, Math.ceil((step * words.length) / steps)).join(''));
  }
  return frames;
}

/** Waits, unless the run is cancelled first: then it rejects straight away, as a live call does */
export function mockPause(ms: number, context: Pick<ExecutorContext, 'signal' | 'executionControl'>): Promise<void> {
  const cancelled = () => context.signal?.aborted || context.executionControl.current === 'cancelled';
  if (cancelled()) return Promise.reject(new Error('Execution cancelled'));
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Execution cancelled'));
    };
    const timer = setTimeout(() => {
      context.signal?.removeEventListener('abort', onAbort);
      if (cancelled()) reject(new Error('Execution cancelled'));
      else resolve();
    }, ms);
    context.signal?.addEventListener('abort', onAbort, { once: true });
  });
}
