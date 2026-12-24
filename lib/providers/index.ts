/**
 * Provider index for auto-registration.
 * Importing this file ensures all providers are registered in the global registry.
 */

// Import all providers to trigger auto-registration
import './openai';
import './anthropic';
import './google';
import './ollama';
import { syncEndpointProviders } from './endpoint-sync';

// Re-export registry functions for convenience
export { registerProvider, getProvider, getAllModels } from './registry';
export { syncEndpointProviders };

// The endpoints a user added are in browser storage, so there are none on the server
if (typeof window !== 'undefined') syncEndpointProviders();
