import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { trackPresses } from '@/lib/press';

const pointer = (type: string, button = 0) => Object.assign(new Event(type), { button });

describe('trackPresses', () => {
  let page: EventTarget;
  let press: ReturnType<typeof trackPresses>;
  const fire = (type: string, button?: number) => page.dispatchEvent(pointer(type, button));

  beforeEach(() => {
    vi.useFakeTimers();
    page = new EventTarget();
    press = trackPresses(page);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('knows whether the main button is down', () => {
    expect(press.isDown()).toBe(false);
    fire('pointerdown');
    expect(press.isDown()).toBe(true);
    fire('pointerup');
    expect(press.isDown()).toBe(false);
  });

  it('does not count another button, which makes no click', () => {
    fire('pointerdown', 2);
    expect(press.isDown()).toBe(false);
  });

  it('waits for the click, and runs before a listener on what was clicked', () => {
    const order: string[] = [];
    fire('pointerdown');
    press.afterPress(() => order.push('commit'));
    page.addEventListener('click', () => order.push('click'));

    fire('pointerup');
    expect(order).toEqual([]);
    fire('click');
    expect(order).toEqual(['commit', 'click']);

    vi.runAllTimers();
    fire('click');
    expect(order.filter((o) => o === 'commit')).toHaveLength(1);
  });

  it.each(['pointerup', 'pointercancel', 'contextmenu'])('runs after a press that ends with %s and no click', (end) => {
    const run = vi.fn();
    fire('pointerdown');
    press.afterPress(run);

    fire(end);
    expect(press.isDown()).toBe(false);
    expect(run).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('does not run once it is called off', () => {
    const run = vi.fn();
    fire('pointerdown');
    const callOff = press.afterPress(run);
    callOff();

    fire('pointerup');
    fire('click');
    vi.runAllTimers();
    expect(run).not.toHaveBeenCalled();
  });
});
