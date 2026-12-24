import type { CompletionParams, ModelProvider } from './base';

/**
 * Makes a request with the caller's temperature where the model takes one.
 * Some models only run at their default temperature and answer anything else
 * with a 400. Models known to do so (`fixedTemperature` in pricing.ts) are never
 * sent one; any other model that rejects it is asked once more without it.
 */
export async function withTemperature<T>(
  provider: Pick<ModelProvider, 'name' | 'models'>,
  params: CompletionParams,
  request: (temperature: number | undefined) => Promise<T>,
): Promise<T> {
  const fixed = provider.models.find((m) => m.id === params.model)?.fixedTemperature;
  if (fixed || params.temperature === undefined) return request(undefined);
  try {
    return await request(params.temperature);
  } catch (error: unknown) {
    const rejected = error instanceof Error && 'status' in error &&
      (error as { status: number }).status === 400 && /temperature/i.test(error.message);
    if (!rejected) throw error;
    console.warn(`[${provider.name}] ${params.model} does not accept temperature ${params.temperature}; retrying at its default.`);
    return request(undefined);
  }
}
