/** The parts of a `KeyboardEvent` the undo shortcuts look at */
export type ShortcutEvent = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  target: unknown;
};

/** Inputs with nothing to type in: the browser has no undo of its own for them */
const NOT_TEXT = new Set(['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'color', 'file', 'image']);

/** Where the browser has its own undo, for the text being typed */
function isTextField(target: unknown): boolean {
  if (typeof target !== 'object' || target === null) return false;
  const element = target as { tagName?: unknown; type?: unknown; isContentEditable?: unknown };
  if (element.isContentEditable === true) return true;
  if (typeof element.tagName !== 'string') return false;
  const tag = element.tagName.toUpperCase();
  if (tag === 'TEXTAREA') return true;
  return tag === 'INPUT' && !(typeof element.type === 'string' && NOT_TEXT.has(element.type.toLowerCase()));
}

/**
 * What a key press asks of the undo history: Cmd/Ctrl+Z undoes,
 * Shift+Cmd/Ctrl+Z and Ctrl+Y redo. Null for anything else, and while the
 * cursor is in a text field, where the key press belongs to the field. A
 * dropdown or checkbox keeps focus after a click but has no undo of its own,
 * so there the shortcut acts on the workflow. Null too while a dialog covers
 * the canvas: the workflow should not change behind it.
 */
export function undoShortcut(event: ShortcutEvent, { modalOpen = false } = {}): 'undo' | 'redo' | null {
  if (modalOpen) return null;
  if (event.altKey || !(event.metaKey || event.ctrlKey)) return null;
  if (isTextField(event.target)) return null;
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  if (key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey) return 'redo';
  return null;
}
