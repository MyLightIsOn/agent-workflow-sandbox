import { describe, it, expect } from 'vitest';
import { undoShortcut, type ShortcutEvent } from '@/lib/store/undo-shortcut';

const press = (keys: Partial<ShortcutEvent>): ShortcutEvent => ({
  key: 'z',
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  target: { tagName: 'DIV' },
  ...keys,
});

describe('undoShortcut', () => {
  it.each([
    [{ key: 'z', metaKey: true }, 'undo'],
    [{ key: 'z', ctrlKey: true }, 'undo'],
    [{ key: 'Z', metaKey: true, shiftKey: true }, 'redo'],
    [{ key: 'z', ctrlKey: true, shiftKey: true }, 'redo'],
    [{ key: 'y', ctrlKey: true }, 'redo'],
    [{ key: 'Y', ctrlKey: true }, 'redo'],
    [{ key: 'y', metaKey: true }, null], // Cmd+Y belongs to the browser on macOS
    [{ key: 'y', ctrlKey: true, shiftKey: true }, null],
    [{ key: 'z' }, null],
    [{ key: 'z', shiftKey: true }, null],
    [{ key: 'z', metaKey: true, altKey: true }, null],
    [{ key: 'x', metaKey: true }, null],
  ] as const)('%o → %s', (keys, expected) => {
    expect(undoShortcut(press(keys))).toBe(expected);
  });

  it.each(['INPUT', 'TEXTAREA', 'input', 'textarea'])('leaves %s alone', (tagName) => {
    expect(undoShortcut(press({ metaKey: true, target: { tagName } }))).toBeNull();
    expect(undoShortcut(press({ metaKey: true, shiftKey: true, key: 'Z', target: { tagName } }))).toBeNull();
  });

  it.each(['text', 'search', 'number', 'url', 'email', 'password', ''])('leaves an input of type "%s" alone', (type) => {
    expect(undoShortcut(press({ metaKey: true, target: { tagName: 'INPUT', type } }))).toBeNull();
  });

  // Controls with nothing of their own to undo: focus stays on them after a click
  it.each([
    { tagName: 'SELECT' },
    { tagName: 'BUTTON' },
    { tagName: 'INPUT', type: 'checkbox' },
    { tagName: 'INPUT', type: 'radio' },
    { tagName: 'INPUT', type: 'range' },
    { tagName: 'INPUT', type: 'file' },
  ])('acts on the workflow when focus is on %o', (target) => {
    expect(undoShortcut(press({ metaKey: true, target }))).toBe('undo');
  });

  it('leaves a contenteditable element alone', () => {
    expect(undoShortcut(press({ metaKey: true, target: { tagName: 'DIV', isContentEditable: true } }))).toBeNull();
  });

  it('leaves the workflow alone while a dialog is open', () => {
    expect(undoShortcut(press({ metaKey: true }), { modalOpen: true })).toBeNull();
    expect(undoShortcut(press({ metaKey: true, shiftKey: true }), { modalOpen: true })).toBeNull();
    expect(undoShortcut(press({ metaKey: true }), { modalOpen: false })).toBe('undo');
  });

  it('works when the target is null', () => {
    expect(undoShortcut(press({ metaKey: true, target: null }))).toBe('undo');
  });
});
