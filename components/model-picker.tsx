'use client';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import '@/lib/providers';
import { isDemo } from '@/lib/demo';
import { trackPresses } from '@/lib/press';
import {
  draftAction, matchingSuggestions, modelLabel, modelNote, modelToCommit, type ModelDraft,
} from '@/lib/providers/model-picker';
import { getApiKey } from '@/lib/storage/api-keys';
import { useWorkflowStore } from '@/lib/store/workflow-store';
import { cn } from '@/lib/utils';

// Here and not in the field: the press that takes the focus starts before the blur
const presses = typeof window === 'undefined' ? null : trackPresses(window);

/**
 * A text field for a model, with the listed models as suggestions. Any model ID
 * can be typed. `onChange` is called once per change, on pick, Enter or blur,
 * so that a typed model is one undo step.
 *
 * Give it a `key` when the same place can show another node's model, or what
 * was being typed for one node carries over to the next.
 */
export function ModelPicker({
  value,
  onChange,
  ariaLabel,
  compact = false,
  disabled = false,
  live = false,
  onlyProvider,
}: {
  value: string;
  onChange: (model: string) => void;
  ariaLabel: string;
  /** For a pill: no frame, the model's name while not editing, and the note as a tooltip */
  compact?: boolean;
  disabled?: boolean;
  /** Whether a run calls the model: a missing key is then a warning */
  live?: boolean;
  /** Suggest one provider's models and read/write the bare ID, where empty means "none" */
  onlyProvider?: string;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const noteId = `${id}-note`;
  const listRef = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  // Typed text. Once committed it stays only until `value` changes: a parent
  // that refuses it (the loop, for a malformed model) leaves it on show with its note
  const [draft, setDraft] = useState<ModelDraft | null>(null);
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setDraft(null);
  }
  const settingsOpen = useWorkflowStore(s => s.settingsOpen);

  const groups = open && !disabled
    ? matchingSuggestions(draft && !draft.committed ? draft.text : '', onlyProvider)
    : [];
  const options = groups.flatMap((group) => group.models);
  const listShown = options.length > 0;
  const active = options[activeIndex];
  const optionId = (index: number) => `${listId}-${index}`;

  const text = draft?.text ?? (compact && !focused ? modelLabel(value) : value);
  const committed = draft?.committed ? draft.text : value;
  const hasNote = onlyProvider === undefined && committed !== '' && !isDemo();
  const note = useMemo(
    () => (hasNote ? modelNote(committed, (provider) => getApiKey(provider) !== '', { live }) : null),
    // settingsOpen: keys and endpoints change in Settings, so look again when it closes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasNote, committed, live, settingsOpen],
  );

  const closeList = () => {
    setOpen(false);
    setActiveIndex(-1);
  };

  const commit = (typed: string) => {
    closeList();
    const model = modelToCommit(typed, value, onlyProvider);
    setDraft(model === null ? null : { text: model, committed: true });
    if (model !== null) onChange(model);
  };

  const callOffRef = useRef<(() => void) | null>(null);
  const leave = (event: 'enter' | 'blur' | 'unmount') => {
    callOffRef.current?.();
    callOffRef.current = null;
    const action = draftAction(event, draft, { pressing: presses?.isDown() ?? false, listShown });
    if (action === 'commit' && draft) {
      commit(draft.text);
      return;
    }
    closeList();
    if (action === 'commit-after-press') {
      // Flushed, so that the click that ends the press is handled with the new model
      callOffRef.current = presses?.afterPress(() => flushSync(() => leaveRef.current('enter'))) ?? null;
    }
  };

  const leaveRef = useRef(leave);
  useEffect(() => {
    leaveRef.current = leave;
  });
  // Selecting another node can unmount the field before it blurs, or before the press that
  // blurred it is over: keep what was typed
  useEffect(() => () => leaveRef.current('unmount'), []);

  // The list can open below the visible part of the panel
  useEffect(() => {
    if (listShown) listRef.current?.scrollIntoView({ block: 'nearest' });
  }, [listShown]);
  useEffect(() => {
    if (activeIndex >= 0) document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, listId]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!listShown) {
        setOpen(true);
        return;
      }
      const last = options.length - 1;
      setActiveIndex(e.key === 'ArrowDown'
        ? (activeIndex >= last ? 0 : activeIndex + 1)
        : (activeIndex <= 0 ? last : activeIndex - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (active) commit(active.value);
      else leave('enter');
    } else if (e.key === 'Escape' && draftAction('escape', draft, { pressing: false, listShown }) === 'discard') {
      // Only the field's own business: a dialog around it stays open
      e.nativeEvent.stopImmediatePropagation();
      closeList();
      setDraft(null);
    }
  };

  return (
    <div className="relative grid gap-1.5">
      <input
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={listShown}
        aria-controls={listShown ? listId : undefined}
        aria-activedescendant={active ? optionId(activeIndex) : undefined}
        aria-describedby={note && !compact ? noteId : undefined}
        title={compact ? note?.text : undefined}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        placeholder={onlyProvider === undefined ? 'provider/model-id' : 'model ID, as the server lists it'}
        className={compact
          ? 'w-40 truncate border-none bg-transparent text-xs text-foreground outline-none disabled:opacity-60'
          : 'field'}
        value={text}
        onChange={(e) => {
          setDraft({ text: e.target.value, committed: false });
          setActiveIndex(-1);
          setOpen(true);
        }}
        onClick={(e) => {
          if (open) return;
          setOpen(true);
          // Typing then replaces the model
          e.currentTarget.select();
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          leave('blur');
        }}
        onKeyDown={onKeyDown}
      />
      {listShown && (
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          // Keep the focus in the field, so that a click on the list is not a blur
          onMouseDown={(e) => e.preventDefault()}
          className={cn(
            'absolute left-0 z-50 max-h-64 overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-xl shadow-black/50',
            compact ? 'top-6 w-64' : 'top-9 w-full',
          )}
        >
          {groups.map((group) => (
            <div key={group.provider} role="group" aria-label={group.provider}>
              <div className="eyebrow px-2 pb-1 pt-1.5" aria-hidden="true">{group.provider}</div>
              {group.models.map((model) => {
                const index = options.indexOf(model);
                return (
                  <div
                    key={model.value}
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === activeIndex}
                    title={model.value}
                    onClick={() => commit(model.value)}
                    className={cn(
                      'cursor-pointer truncate rounded px-2 py-1 text-xs text-foreground hover:bg-accent',
                      index === activeIndex && 'bg-accent',
                    )}
                  >
                    {model.label}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
      {note && !compact && (
        <div id={noteId} className={`text-[11px] ${note.kind === 'warning' ? 'text-warning' : 'text-muted-foreground'}`}>
          {note.text}
        </div>
      )}
    </div>
  );
}
