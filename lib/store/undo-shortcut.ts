/** The parts of a `KeyboardEvent` the undo shortcuts look at */
export type ShortcutEvent = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  target: unknown;
};

const TEXT_FIELDS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/** Where the browser has its own undo, for the text being typed */
function isTextField(target: unknown): boolean {
  if (typeof target !== 'object' || target === null) return false;
  const element = target as { tagName?: unknown; isContentEditable?: unknown };
  if (element.isContentEditable === true) return true;
  return typeof element.tagName === 'string' && TEXT_FIELDS.has(element.tagName.toUpperCase());
}

/**
 * What a key press asks of the undo history: Cmd/Ctrl+Z undoes,
 * Shift+Cmd/Ctrl+Z and Ctrl+Y redo. Null for anything else, and while the
 * cursor is in a text field, where the key press belongs to the field.
 */
export function undoShortcut(event: ShortcutEvent): 'undo' | 'redo' | null {
  if (event.altKey || !(event.metaKey || event.ctrlKey)) return null;
  if (isTextField(event.target)) return null;
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  if (key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey) return 'redo';
  return null;
}
