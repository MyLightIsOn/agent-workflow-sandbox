'use client';

import { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { getProvider } from '@/lib/providers';
import { isEnvKey } from '@/lib/storage/api-keys';
import { CheckCircle2, AlertCircle, XCircle, Loader2 } from 'lucide-react';

type ProviderName = 'openai' | 'anthropic' | 'google' | 'ollama';

interface ProviderConfigProps {
  provider: ProviderName;
  apiKey: string;
  onApiKeyChange: (provider: ProviderName, key: string) => void;
}

/** 'untested' covers both "no key yet" and "key present but not checked" */
type ValidationStatus = 'untested' | 'valid' | 'invalid' | 'testing';

const PROVIDER_LABELS: Record<ProviderName, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google AI',
  ollama: 'Ollama (Local)',
};

const PROVIDER_PLACEHOLDERS: Record<ProviderName, string> = {
  openai: 'sk-...',
  anthropic: 'sk-ant-...',
  google: 'AI...',
  ollama: 'http://localhost:11434',
};

function maskKey(key: string): string {
  if (key.length <= 8) return '***';
  return key.slice(0, 6) + '***';
}

export default function ProviderConfig({
  provider,
  apiKey,
  onApiKeyChange,
}: ProviderConfigProps) {
  const [validationStatus, setValidationStatus] =
    useState<ValidationStatus>('untested');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [modelCount, setModelCount] = useState<number>(0);

  const fromEnv = isEnvKey(provider);

  const isOllama = provider === 'ollama';
  const hasKey = apiKey.trim() !== '';

  // A result only describes the key it was tested with
  useEffect(() => {
    setValidationStatus('untested');
    setErrorMessage('');
  }, [provider, apiKey]);

  const handleTest = async () => {
    setValidationStatus('testing');
    setErrorMessage('');

    try {
      const providerInstance = getProvider(provider);
      if (!providerInstance) {
        setValidationStatus('invalid');
        setErrorMessage('Provider not found');
        return;
      }

      // For Ollama, we check connection without needing a key
      const keyToTest = provider === 'ollama' ? '' : apiKey;

      if (provider !== 'ollama' && !keyToTest.trim()) {
        setValidationStatus('invalid');
        setErrorMessage('API key is required');
        return;
      }

      const isValid = await providerInstance.validateApiKey(keyToTest);

      if (isValid) {
        setValidationStatus('valid');
        setErrorMessage('');

        // For Ollama, get model count
        if (provider === 'ollama') {
          setModelCount(providerInstance.models.length);
        }
      } else {
        setValidationStatus('invalid');
        setErrorMessage('Invalid API key or connection failed');
      }
    } catch (error) {
      setValidationStatus('invalid');
      setErrorMessage(
        error instanceof Error ? error.message : 'Validation failed'
      );
    }
  };

  const renderStatusIndicator = () => {
    switch (validationStatus) {
      case 'valid':
        return (
          <div className="flex items-center gap-2 text-sm text-success dark:text-success">
            <CheckCircle2 className="size-4" />
            <span>
              Connected
              {provider === 'ollama' && modelCount > 0 && (
                <> - {modelCount} model{modelCount !== 1 ? 's' : ''} available</>
              )}
            </span>
          </div>
        );
      case 'invalid':
        return (
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 text-sm text-destructive dark:text-destructive">
              <XCircle className="size-4" />
              <span>Invalid</span>
            </div>
            {errorMessage && (
              <p className="text-xs text-destructive dark:text-destructive">
                {errorMessage}
              </p>
            )}
          </div>
        );
      case 'testing':
        return (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span>Testing...</span>
          </div>
        );
      case 'untested':
      default:
        // Ollama needs no key, so it is never "not configured"
        return (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <AlertCircle className="size-4" />
            <span>
              {isOllama
                ? 'Not tested yet. Test checks that Ollama is running locally.'
                : hasKey
                  ? `${fromEnv ? 'Key loaded from .env' : 'Key entered'}, not tested yet`
                  : 'Not configured'}
            </span>
          </div>
        );
    }
  };

  return (
    <div className="space-y-2 rounded-lg border p-4">
      <div className="flex items-center gap-2">
        <span className="font-medium">{PROVIDER_LABELS[provider]}</span>
        {fromEnv && (
          <span className="rounded-full bg-success/15 px-2 py-0.5 text-xs font-medium text-success dark:bg-success/15 dark:text-success">
            From .env
          </span>
        )}
      </div>

      <div className="flex gap-2">
        {fromEnv ? (
          <Input
            type="text"
            value={maskKey(apiKey)}
            disabled
            readOnly
            className="flex-1 font-mono"
          />
        ) : isOllama ? (
          <Input
            type="text"
            value="http://localhost:11434"
            disabled
            readOnly
            className="flex-1"
          />
        ) : (
          <Input
            type="password"
            placeholder={PROVIDER_PLACEHOLDERS[provider]}
            value={apiKey}
            onChange={(e) => onApiKeyChange(provider, e.target.value)}
            className="flex-1"
          />
        )}

        <Button
          onClick={handleTest}
          disabled={validationStatus === 'testing' || (!isOllama && !hasKey)}
          variant="outline"
          size="default"
        >
          {validationStatus === 'testing' ? 'Testing...' : 'Test'}
        </Button>
      </div>

      {fromEnv && (
        <p className="text-xs text-muted-foreground">
          Set in your .env file. Edit it there and restart the dev server to change it.
        </p>
      )}
      {!fromEnv && !isOllama && (
        <p className="text-xs text-muted-foreground">
          Stored in this browser only. Clear the field and save to remove the key.
        </p>
      )}

      {renderStatusIndicator()}
    </div>
  );
}
