/**
 * The logic of the endpoint cards and the default-model select in Settings.
 * Nothing here reads or writes storage; see `./save-endpoints` for that.
 */

import {
  DEFAULT_PROVIDER_ORDER, defaultModelFor, isHostedProvider, type HostedProvider,
} from '../providers/default-model';
import { formatModel, parseModel } from '../providers/model-id';
import { getModelConfig } from '../providers/pricing';
import { endpointNameProblem, normalizeBaseUrl, type Endpoint } from '../storage/endpoints';

/** An endpoint as it is being edited. For its API key, use `applicableKey` and `withKey` */
export interface EndpointCard {
  id: number;
  /** The base URL in storage, or null on a card that has not been saved. A saved name is fixed */
  storedBaseUrl: string | null;
  name: string;
  baseUrl: string;
  /** The key for the server at `storedBaseUrl`. On a card that has not been saved, the key */
  ownKey: string;
  /** A key typed while the card pointed at another server, or null */
  movedKey: string | null;
  defaultModel: string;
}

let nextId = 0;

export function newCard(): EndpointCard {
  return {
    id: nextId++, storedBaseUrl: null, name: '', baseUrl: '', ownKey: '', movedKey: null, defaultModel: '',
  };
}

export function cardsFromEndpoints(endpoints: Endpoint[], keyOf: (name: string) => string): EndpointCard[] {
  return endpoints.map(({ name, baseUrl, defaultModel = '' }) => ({
    id: nextId++, storedBaseUrl: baseUrl, name, baseUrl, ownKey: keyOf(name), movedKey: null, defaultModel,
  }));
}

/** Scheme, host and port, or null for a text that is not a URL */
function originOf(url: string): string | null {
  try {
    return new URL(url.trim()).origin;
  } catch {
    return null;
  }
}

/** Whether a saved card now points at another server. A changed path is the same server */
const hasMoved = ({ storedBaseUrl, baseUrl }: EndpointCard) =>
  storedBaseUrl !== null && originOf(baseUrl) !== originOf(storedBaseUrl);

/**
 * The key that applies to the card as it is now: what the field shows, Test sends and
 * Save stores. A key is never carried to another server than the one it was saved for.
 */
export function applicableKey(card: EndpointCard): string {
  return card.movedKey ?? (hasMoved(card) ? '' : card.ownKey);
}

/** The card with the key field's new text */
export function withKey(card: EndpointCard, text: string): EndpointCard {
  // Emptied again, the field is as if nothing was typed: the own key can still come back
  if (hasMoved(card)) return { ...card, movedKey: text || null };
  return { ...card, ownKey: text, movedKey: null };
}

/** Why the key field is empty after a move to another server, or null */
export function keyNote(card: EndpointCard): string | null {
  if (card.storedBaseUrl === null || !hasMoved(card) || !card.ownKey || applicableKey(card)) return null;
  return `The saved key was for ${originOf(card.storedBaseUrl)}. Enter the key for this server, or leave it empty if it needs none.`;
}

/** The provider whose models are suggested, or '' for none: only a stored URL has a fetched list */
export function suggestionProvider(card: EndpointCard): string {
  return card.storedBaseUrl !== null && normalizeBaseUrl(card.baseUrl) === card.storedBaseUrl ? card.name : '';
}

/** The message to show under each field, or null */
export function cardProblems(
  card: EndpointCard,
  cards: EndpointCard[],
): { name: string | null; baseUrl: string | null } {
  const otherNames = cards.filter((c) => c.id !== card.id).map((c) => c.name);
  return {
    // A saved name was checked when it was added. A duplicate is the new card's to fix
    name: card.storedBaseUrl !== null ? null : endpointNameProblem(card.name, otherNames),
    baseUrl: normalizeBaseUrl(card.baseUrl) === null ? 'Enter an http or https URL.' : null,
  };
}

/** The list to store, or null while any card has a problem */
export function endpointsToSave(cards: EndpointCard[]): Endpoint[] | null {
  const endpoints: Endpoint[] = [];
  for (const card of cards) {
    const baseUrl = normalizeBaseUrl(card.baseUrl);
    if (baseUrl === null || cardProblems(card, cards).name !== null) return null;
    const defaultModel = card.defaultModel.trim();
    endpoints.push({ name: card.name, baseUrl, ...(defaultModel && { defaultModel }) });
  }
  return endpoints;
}

const HOSTED_NAMES: Record<HostedProvider, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google AI',
};

/** The cards that can be the default: a usable name and a default model */
const cardsWithModel = (cards: EndpointCard[]) =>
  cards.filter((card) => card.defaultModel.trim() !== '' && cardProblems(card, cards).name === null);

/** A provider name that can be chosen: a hosted one, or a card that can be the default */
const isOffered = (name: string, cards: EndpointCard[]) =>
  isHostedProvider(name) || cardsWithModel(cards).some((card) => card.name === name);

/**
 * The value the default-model select shows, '' for Automatic. `stored` is the preference
 * in storage; `picked` is what the user chose in the select, null while it is untouched.
 * A stored preference is shown even if it cannot be used now, since it is still stored.
 */
export function shownPreference(stored: string | null, picked: string | null, cards: EndpointCard[]): string {
  if (picked === null) return stored ?? '';
  return isOffered(picked, cards) ? picked : '';
}

/**
 * What the default-model select offers besides "Automatic". A value is a provider name.
 * A stored preference that cannot be used is an option of its own while it is the one shown.
 */
export function defaultModelOptions(
  stored: string | null,
  picked: string | null,
  cards: EndpointCard[],
): { value: string; label: string }[] {
  const hosted = DEFAULT_PROVIDER_ORDER.map((provider) => {
    const model = defaultModelFor(provider);
    const displayName = getModelConfig(parseModel(model)?.id ?? '')?.displayName ?? model;
    return { value: provider as string, label: `${HOSTED_NAMES[provider]}: ${displayName}` };
  });
  const options = [...hosted, ...cardsWithModel(cards).map((card) => ({
    value: card.name,
    label: `${card.name}: ${card.defaultModel.trim()}`,
  }))];

  const shown = shownPreference(stored, picked, cards);
  if (shown !== '' && !isOffered(shown, cards)) {
    const exists = cards.some((card) => card.name === shown);
    options.push({ value: shown, label: `${shown}: ${exists ? 'endpoint has no default model' : 'endpoint not available'}` });
  }
  return options;
}

/** The preference to store: the one shown. An untouched one stays, even if it cannot be used now */
export function preferenceToSave(
  stored: string | null,
  picked: string | null,
  cards: EndpointCard[],
): string | null {
  return shownPreference(stored, picked, cards) || null;
}

/**
 * A note for a default model that starts with the endpoint's name, or null. The field
 * takes the server's own ID, but some do start that way (OpenRouter's `openrouter/auto`).
 */
export function defaultModelHint({ name, defaultModel }: EndpointCard): string | null {
  const model = defaultModel.trim();
  if (name === '' || !model.startsWith(formatModel(name, ''))) return null;
  return `Agents will use ${formatModel(name, model)}. Leave out "${formatModel(name, '')}" unless the server's own model ID starts with it.`;
}

export function connectedMessage(modelCount: number): string {
  return `Connected: ${modelCount} model${modelCount === 1 ? '' : 's'}`;
}
