/**
 * Tells whether a mouse or touch press is in progress, and runs something once it is over.
 *
 * A field that saves on blur loses the focus when the button goes down. If saving moves
 * the control under the pointer, the button comes up over something else and the browser
 * sends no click. So whatever changes the layout waits for the press to end.
 */
export interface PressTracker {
  isDown(): boolean;
  /**
   * Runs `run` once: as the press's click arrives, before the clicked control handles it,
   * so that Run or Save sees what was typed; or right after a press that makes no click.
   * Returns a function that calls it off.
   */
  afterPress(run: () => void): () => void;
}

/** @param page the window; listeners are on the capture phase, so nothing in the page can hide a press */
export function trackPresses(page: EventTarget): PressTracker {
  let down = false;
  const waiting = new Set<() => void>();

  const finish = () => {
    const runs = [...waiting];
    waiting.clear();
    for (const run of runs) run();
  };
  const end = () => {
    down = false;
    // The click, if there is one, comes in the same task as the end of the press
    if (waiting.size > 0) setTimeout(finish, 0);
  };

  page.addEventListener('pointerdown', (event) => {
    // Only the main button makes a click
    if ((event as PointerEvent).button === 0) down = true;
  }, true);
  // Opening a context menu (Ctrl+click on a Mac) can swallow the pointerup
  for (const type of ['pointerup', 'pointercancel', 'contextmenu']) page.addEventListener(type, end, true);
  page.addEventListener('click', finish, true);

  return {
    isDown: () => down,
    afterPress(run) {
      // Its own function, so that the same `run` can wait twice
      const once = () => run();
      waiting.add(once);
      return () => void waiting.delete(once);
    },
  };
}
