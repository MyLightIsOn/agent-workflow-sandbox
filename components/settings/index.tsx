'use client';

import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import EndpointConfig from './endpoint-config';
import ProviderConfig from './provider-config';
import { getApiKey, setApiKey, removeApiKey, isEnvKey } from '@/lib/storage/api-keys';
import { listEndpoints } from '@/lib/storage/endpoints';
import { getPreferredProvider, setPreferredProvider } from '@/lib/providers/default-model';
import {
  cardProblems, cardsFromEndpoints, defaultModelOptions, endpointsToSave, newCard, preferenceToSave,
  shownPreference, type EndpointCard,
} from '@/lib/settings/endpoint-form';
import { saveEndpointCards } from '@/lib/settings/save-endpoints';
import { isLiveWarningDismissed, setLiveWarningDismissed } from '@/lib/store/workflow-store';

type ProviderName = 'openai' | 'anthropic' | 'google' | 'ollama';

interface SettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function SettingsModal({
  open,
  onOpenChange,
}: SettingsModalProps) {
  const providers: ProviderName[] = ['openai', 'anthropic', 'google', 'ollama'];

  // Local state for API keys during editing
  const [apiKeys, setApiKeys] = useState<Record<ProviderName, string>>({
    openai: '',
    anthropic: '',
    google: '',
    ollama: '',
  });

  // The endpoints, as edited; stored on Save like the keys
  const [cards, setCards] = useState<EndpointCard[]>([]);
  const canSave = endpointsToSave(cards) !== null;

  const [storedPreference, setStoredPreference] = useState<string | null>(null);
  // What the user picked in the select: '' is Automatic, null is "not touched"
  const [pickedPreference, setPickedPreference] = useState<string | null>(null);
  // The cost warning before agents go live; "Don't show this again" turns it off
  const [liveWarning, setLiveWarning] = useState(true);

  // Load API keys from storage when modal opens
  useEffect(() => {
    if (open) {
      setCards(cardsFromEndpoints(listEndpoints(), getApiKey));
      setStoredPreference(getPreferredProvider());
      setPickedPreference(null);
      setLiveWarning(!isLiveWarningDismissed());
      const loadedKeys: Record<ProviderName, string> = {
        openai: getApiKey('openai'),
        anthropic: getApiKey('anthropic'),
        google: getApiKey('google'),
        ollama: getApiKey('ollama'),
      };
      setApiKeys(loadedKeys);
    }
  }, [open]);

  const handleApiKeyChange = (provider: ProviderName, key: string) => {
    setApiKeys((prev) => ({
      ...prev,
      [provider]: key,
    }));
  };

  const handleCardChange = (id: number, patch: Partial<EndpointCard>) => {
    setCards((prev) => prev.map((card) => (card.id === id ? { ...card, ...patch } : card)));
  };

  const handleSave = () => {
    if (!saveEndpointCards(cards)) return;
    // Save API keys to localStorage, skipping env-sourced keys (and Ollama, which has none)
    providers.forEach((provider) => {
      if (isEnvKey(provider) || provider === 'ollama') return;
      const key = apiKeys[provider].trim();
      // An emptied field means "forget this key"
      if (key) setApiKey(provider, key);
      else removeApiKey(provider);
    });
    setPreferredProvider(preferenceToSave(storedPreference, pickedPreference, cards));
    setLiveWarningDismissed(!liveWarning);
    onOpenChange(false);
  };

  const handleCancel = () => {
    // Reset to stored values
    const loadedKeys: Record<ProviderName, string> = {
      openai: getApiKey('openai'),
      anthropic: getApiKey('anthropic'),
      google: getApiKey('google'),
      ollama: getApiKey('ollama'),
    };
    setApiKeys(loadedKeys);
    setCards(cardsFromEndpoints(listEndpoints(), getApiKey));
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogClose onClick={() => onOpenChange(false)} />
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <h3 className="mb-4 text-sm font-medium text-muted-foreground">
              API Keys
            </h3>
            <div className="space-y-4">
              {providers.map((provider) => (
                <ProviderConfig
                  key={provider}
                  provider={provider}
                  apiKey={apiKeys[provider]}
                  onApiKeyChange={handleApiKeyChange}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6">
          <h3 className="mb-2 text-sm font-medium text-muted-foreground">OpenAI-compatible endpoints</h3>
          <p className="mb-4 text-xs text-muted-foreground">
            Servers that speak the OpenAI chat API, such as OpenRouter, LM Studio or vLLM. An agent uses one
            with a model written as name/model-id.
          </p>
          <div className="space-y-4">
            {cards.map((card) => (
              <EndpointConfig
                key={card.id}
                card={card}
                problems={cardProblems(card, cards)}
                onChange={handleCardChange}
                onRemove={(id) => setCards((prev) => prev.filter((c) => c.id !== id))}
              />
            ))}
            <Button variant="outline" onClick={() => setCards((prev) => [...prev, newCard()])}>
              Add endpoint
            </Button>
          </div>
        </div>

        <div className="mt-6">
          <h3 className="mb-2 text-sm font-medium text-muted-foreground">Default model</h3>
          <select
            className="field w-full"
            aria-label="Default model provider"
            value={shownPreference(storedPreference, pickedPreference, cards)}
            onChange={(e) => setPickedPreference(e.target.value)}
          >
            <option value="">Automatic: a provider with a key, then an endpoint</option>
            {defaultModelOptions(storedPreference, pickedPreference, cards).map(({ value, label }) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground/80">
            The model that built-in templates and new agents start with. Agents still start in mock mode.
            Automatic takes the first of OpenAI, Anthropic and Google AI that has a key, then the first
            endpoint with a default model. If the provider you choose has no key, the automatic choice is
            used instead when there is one.
          </p>
        </div>

        <label className="mt-6 flex cursor-pointer items-center gap-2 text-sm text-foreground/85">
          <input
            type="checkbox"
            checked={liveWarning}
            onChange={(e) => setLiveWarning(e.target.checked)}
            className="size-4 cursor-pointer"
          />
          Show the cost warning before switching agents to live
        </label>

        <div className="mt-6 flex justify-end gap-2">
          <Button onClick={handleCancel} variant="outline">
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!canSave}>Save</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
