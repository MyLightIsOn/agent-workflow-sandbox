import { describe, expect, it } from 'vitest';
import { formatMockResponses, parseMockResponses, pickMockResponse } from '@/lib/execution/mock-responses';

describe('mock responses', () => {
  it('picks one reply per call and repeats the last', () => {
    const script = ['first', 'second'];
    expect([0, 1, 2, 5].map(i => pickMockResponse(script, i))).toEqual(['first', 'second', 'second', 'second']);
  });

  it('has nothing to pick without a script', () => {
    expect(pickMockResponse(undefined, 0)).toBeUndefined();
    expect(pickMockResponse([], 0)).toBeUndefined();
    expect(pickMockResponse(['  '], 0)).toBeUndefined();
  });

  it('round-trips the properties panel text', () => {
    const script = ['draft one\nwith two lines', 'draft two\n\nAPPROVED'];
    expect(parseMockResponses(formatMockResponses(script))).toEqual(script);
    expect(formatMockResponses(undefined)).toBe('');
  });

  it('splits only on a line that is just the separator, and drops empty entries', () => {
    expect(parseMockResponses('a --- b\n---\n\n  ---  \nc\n')).toEqual(['a --- b', 'c']);
    expect(parseMockResponses('   ')).toEqual([]);
  });
});
