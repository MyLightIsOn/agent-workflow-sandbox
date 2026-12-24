/**
 * What the model field suggests, commits and says about the model in it.
 * Only registered providers are seen: import '@/lib/providers' for the built-in ones.
 */

import { MALFORMED_MODEL_MESSAGE, formatModel, parseModel } from './model-id';
import { findModelConfig, hasKnownPrice, needsApiKey, unknownProviderMessage } from './model-lookup';
import { getProvider, providers } from './registry';

export interface ModelSuggestion {
  /** "provider/model-id" */
  value: string;
  label: string;
}

export interface ModelSuggestionGroup {
  provider: string;
  models: ModelSuggestion[];
}

export type ModelNote = { kind: 'warning' | 'info'; text: string } | null;

/**
 * Every registered provider's listed models, grouped. With `onlyProvider`, that
 * provider's alone, labelled by ID. A provider that lists nothing has no group.
 */
export function modelSuggestions(onlyProvider?: string): ModelSuggestionGroup[] {
  const names = onlyProvider === undefined ? [...providers.keys()] : [onlyProvider];
  return names
    .map((provider) => ({
      provider,
      models: (getProvider(provider)?.models ?? []).map((m) => ({
        value: formatModel(provider, m.id),
        label: onlyProvider === undefined ? m.displayName : m.id,
      })),
    }))
    .filter((group) => group.models.length > 0);
}

/**
 * The suggestions that contain the typed text, in the model string or the label.
 * With `onlyProvider` each value is the bare ID, which is what the field holds then.
 */
export function matchingSuggestions(query: string, onlyProvider?: string): ModelSuggestionGroup[] {
  const wanted = query.trim().toLowerCase();
  return modelSuggestions(onlyProvider)
    .map((group) => ({
      ...group,
      models: group.models
        .map((m) => (onlyProvider === undefined ? m : { ...m, value: m.label }))
        .filter((m) => m.value.toLowerCase().includes(wanted) || m.label.toLowerCase().includes(wanted)),
    }))
    .filter((group) => group.models.length > 0);
}

/**
 * The model to store for the typed text, or null to leave `current` as it is:
 * nothing changed, or the field was emptied where a model is needed. With
 * `onlyProvider` empty is a value of its own and means "none".
 */
export function modelToCommit(text: string, current: string, onlyProvider?: string): string | null {
  const model = text.trim();
  if (model === current) return null;
  if (model === '' && onlyProvider === undefined) return null;
  return model;
}

/** Typed text. Once committed it is only on show, for a parent that refused it */
export interface ModelDraft {
  text: string;
  committed: boolean;
}

export type DraftAction = 'commit' | 'commit-after-press' | 'discard' | 'close' | 'ignore';

/**
 * What the field does with the typed text. Leaving it commits, but not while a press is
 * what took the focus: a commit can move the pressed control from under the pointer, and
 * the click is then lost (see `lib/press.ts`). `close` only closes the list.
 */
export function draftAction(
  event: 'enter' | 'blur' | 'unmount' | 'escape',
  draft: ModelDraft | null,
  { pressing, listShown }: { pressing: boolean; listShown: boolean },
): DraftAction {
  if (event === 'escape') return draft || listShown ? 'discard' : 'ignore';
  if (!draft || draft.committed) return 'close';
  return event === 'blur' && pressing ? 'commit-after-press' : 'commit';
}

/**
 * The one line under the field. First match wins: malformed, unknown provider,
 * missing key, unpriced. A missing key is a warning only where the model is
 * called (`live`): in mock mode everything works without one.
 */
export function modelNote(
  model: string,
  hasKey: (provider: string) => boolean,
  { live = false }: { live?: boolean } = {},
): ModelNote {
  const parsed = parseModel(model);
  if (!parsed) return { kind: 'warning', text: MALFORMED_MODEL_MESSAGE };
  const { provider } = parsed;
  if (!getProvider(provider)) return { kind: 'warning', text: unknownProviderMessage(provider) };
  if (needsApiKey(provider) && !hasKey(provider)) {
    return live
      ? { kind: 'warning', text: `No API key for ${provider}. This will fail until one is added in Settings.` }
      : { kind: 'info', text: `No API key for ${provider}. Add one in Settings to run it live.` };
  }
  if (!hasKnownPrice(model)) {
    return { kind: 'info', text: 'No price is known for this model, so its cost shows as $0.' };
  }
  return null;
}

/** What a pill or a compact label shows: the listed display name, else the ID, else the string */
export function modelLabel(model: string): string {
  return findModelConfig(model)?.displayName ?? parseModel(model)?.id ?? model;
}
