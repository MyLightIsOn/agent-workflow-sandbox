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
import ProviderConfig from './provider-config';
import { getApiKey, setApiKey, removeApiKey, isEnvKey } from '@/lib/storage/api-keys';
import {
  DEFAULT_PROVIDER_ORDER, defaultModelFor, getPreferredProvider, setPreferredProvider,
  type HostedProvider,
} from '@/lib/providers/default-model';
import { getModelConfig } from '@/lib/providers/pricing';
import { parseModel } from '@/lib/providers/model-id';
import { isLiveWarningDismissed, setLiveWarningDismissed } from '@/lib/store/workflow-store';

const PROVIDER_NAMES: Record<HostedProvider, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google AI',
};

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

  // '' means "the first provider that has a key". An endpoint's name has no option here yet:
  // the select shows Automatic, and saving leaves the stored name as it is
  const [preferredProvider, setPreferred] = useState('');
  // The cost warning before agents go live; "Don't show this again" turns it off
  const [liveWarning, setLiveWarning] = useState(true);

  // Load API keys from storage when modal opens
  useEffect(() => {
    if (open) {
      setPreferred(getPreferredProvider() ?? '');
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

  const handleSave = () => {
    // Save API keys to localStorage, skipping env-sourced keys (and Ollama, which has none)
    providers.forEach((provider) => {
      if (isEnvKey(provider) || provider === 'ollama') return;
      const key = apiKeys[provider].trim();
      // An emptied field means "forget this key"
      if (key) setApiKey(provider, key);
      else removeApiKey(provider);
    });
    setPreferredProvider(preferredProvider || null);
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
          <h3 className="mb-2 text-sm font-medium text-muted-foreground">Default model</h3>
          <select
            className="field w-full"
            aria-label="Default model provider"
            value={(DEFAULT_PROVIDER_ORDER as readonly string[]).includes(preferredProvider) ? preferredProvider : ''}
            onChange={(e) => setPreferred(e.target.value)}
          >
            <option value="">Automatic: the first provider with a key</option>
            {DEFAULT_PROVIDER_ORDER.map((provider) => (
              <option key={provider} value={provider}>
                {PROVIDER_NAMES[provider]}: {getModelConfig(parseModel(defaultModelFor(provider))?.id ?? '')?.displayName ?? defaultModelFor(provider)}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground/80">
            The model that built-in templates and new agents start with. Agents still start in mock mode.
            A provider without a key is skipped.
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
          <Button onClick={handleSave}>Save</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
