/**
 * Model strings are "provider/model-id". Only the first slash separates the
 * two: an ID can contain more, as in "openrouter/meta-llama/llama-3.1-70b".
 */
export interface ParsedModel {
  provider: string;
  id: string;
}

export const MALFORMED_MODEL_MESSAGE = 'Write the model as provider/model-id.';

/** Null when the provider or the ID is missing */
export function parseModel(model: string): ParsedModel | null {
  const slash = model.indexOf('/');
  if (slash <= 0 || slash === model.length - 1) return null;
  return { provider: model.slice(0, slash), id: model.slice(slash + 1) };
}

export function formatModel(provider: string, id: string): string {
  return `${provider}/${id}`;
}
