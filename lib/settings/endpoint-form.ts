/**
 * The logic of the endpoint cards and the default-model select in Settings.
 * Nothing here reads or writes storage; see `./save-endpoints` for that.
 */

import {
  DEFAULT_PROVIDER_ORDER, defaultModelFor, isHostedProvider, type HostedProvider,
} from '../providers/default-model';
import { parseModel } from '../providers/model-id';
import { getModelConfig } from '../providers/pricing';
import { endpointNameProblem, normalizeBaseUrl, type Endpoint } from '../storage/endpoints';

/** An endpoint as it is being edited: every field is the text in its input */
export interface EndpointCard {
  id: number;
  /** Whether the endpoint is in storage. Its name is fixed from then on */
  saved: boolean;
  name: string;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
}

let nextId = 0;

export function newCard(): EndpointCard {
  return { id: nextId++, saved: false, name: '', baseUrl: '', apiKey: '', defaultModel: '' };
}

export function cardsFromEndpoints(endpoints: Endpoint[], keyOf: (name: string) => string): EndpointCard[] {
  return endpoints.map(({ name, baseUrl, defaultModel = '' }) => ({
    id: nextId++, saved: true, name, baseUrl, apiKey: keyOf(name), defaultModel,
  }));
}

/** The message to show under each field, or null */
export function cardProblems(
  card: EndpointCard,
  cards: EndpointCard[],
): { name: string | null; baseUrl: string | null } {
  const otherNames = cards.filter((c) => c.id !== card.id).map((c) => c.name);
  return {
    // A saved name was checked when it was added. A duplicate is the new card's to fix
    name: card.saved ? null : endpointNameProblem(card.name, otherNames),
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

/** What the default-model select offers besides "Automatic". A value is a provider name */
export function defaultModelOptions(cards: EndpointCard[]): { value: string; label: string }[] {
  const hosted = DEFAULT_PROVIDER_ORDER.map((provider) => {
    const model = defaultModelFor(provider);
    const displayName = getModelConfig(parseModel(model)?.id ?? '')?.displayName ?? model;
    return { value: provider, label: `${HOSTED_NAMES[provider]}: ${displayName}` };
  });
  const endpoints = cardsWithModel(cards).map((card) => ({
    value: card.name,
    label: `${card.name}: ${card.defaultModel.trim()}`,
  }));
  return [...hosted, ...endpoints];
}

/** The option to show as selected: the preferred provider, or '' (Automatic) if it is not offered */
export function shownPreference(preferred: string | null, cards: EndpointCard[]): string {
  if (preferred === null) return '';
  const offered = isHostedProvider(preferred) || cardsWithModel(cards).some((card) => card.name === preferred);
  return offered ? preferred : '';
}

/**
 * The preference to store. `picked` is the value the user chose in the select, null if
 * it was not touched: the stored one then stays, even if it is not offered now.
 */
export function preferenceToSave(
  stored: string | null,
  picked: string | null,
  cards: EndpointCard[],
): string | null {
  return picked === null ? stored : shownPreference(picked, cards) || null;
}

export function connectedMessage(modelCount: number): string {
  return `Connected: ${modelCount} model${modelCount === 1 ? '' : 's'}`;
}
