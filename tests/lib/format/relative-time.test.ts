import { describe, it, expect } from 'vitest';
import { relativeTime } from '@/lib/format/relative-time';

const now = new Date(2026, 11, 22, 12, 0, 0).getTime();
const MIN = 60_000;
const HOUR = 60 * MIN;

describe('relativeTime', () => {
  it('says "just now" under a minute', () => {
    expect(relativeTime(now - 59_000, now)).toBe('just now');
    expect(relativeTime(now, now)).toBe('just now');
  });

  it('counts minutes under an hour', () => {
    expect(relativeTime(now - MIN, now)).toBe('1 min ago');
    expect(relativeTime(now - 59 * MIN, now)).toBe('59 min ago');
  });

  it('counts hours under a day', () => {
    expect(relativeTime(now - HOUR, now)).toBe('1 h ago');
    expect(relativeTime(now - 23 * HOUR, now)).toBe('23 h ago');
  });

  it('gives the date after a day', () => {
    const then = now - 3 * 24 * HOUR;
    expect(relativeTime(then, now)).toBe(new Date(then).toLocaleDateString());
  });

  it('treats a time in the future (clock changed) as just now', () => {
    expect(relativeTime(now + HOUR, now)).toBe('just now');
  });
});
