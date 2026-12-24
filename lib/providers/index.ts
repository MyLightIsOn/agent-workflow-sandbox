/**
 * Provider index for auto-registration.
 * Importing this file ensures all providers are registered in the global registry.
 */

// Import all providers to trigger auto-registration
import './openai';
import './anthropic';
import './google';
import './ollama';
import { isDemo } from '../demo';
import { syncEndpointProviders, watchEndpointStorage } from './endpoint-sync';

// Re-export registry functions for convenience
export { registerProvider, getProvider, getAllModels } from './registry';
export { syncEndpointProviders };

// The endpoints a user added are in browser storage, so there are none on the server.
// The demo has none either
if (typeof window !== 'undefined' && !isDemo()) {
  syncEndpointProviders();
  watchEndpointStorage(window);
}
