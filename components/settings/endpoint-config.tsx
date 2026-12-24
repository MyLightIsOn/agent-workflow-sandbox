'use client';

import { useId, useState } from 'react';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { ModelPicker } from '@/components/model-picker';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { OpenAICompatibleProvider } from '@/lib/providers/openai-compatible';
import {
  applicableKey, cardProblems, connectedMessage, defaultModelHint, keyNote, suggestionProvider, withKey,
  type EndpointCard,
} from '@/lib/settings/endpoint-form';
import { normalizeBaseUrl } from '@/lib/storage/endpoints';

interface EndpointConfigProps {
  card: EndpointCard;
  problems: ReturnType<typeof cardProblems>;
  onChange: (id: number, patch: Partial<EndpointCard>) => void;
  onRemove: (id: number) => void;
}

/** A test and the values it was made with: it says nothing about any others */
interface ConnectionTest {
  baseUrl: string;
  apiKey: string;
  status: 'testing' | 'valid' | 'invalid';
  message: string;
}

function TextField({
  label,
  problem = null,
  ...input
}: { label: string; problem?: string | null } & React.ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-xs text-muted-foreground">{label}</label>
      <Input
        id={id}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={problem !== null}
        aria-describedby={problem !== null ? `${id}-problem` : undefined}
        {...input}
      />
      {problem !== null && (
        <p id={`${id}-problem`} className="text-xs text-destructive">{problem}</p>
      )}
    </div>
  );
}

export default function EndpointConfig({ card, problems, onChange, onRemove }: EndpointConfigProps) {
  const [lastTest, setLastTest] = useState<ConnectionTest | null>(null);
  const apiKey = applicableKey(card);
  const note = keyNote(card);
  const modelHint = defaultModelHint(card);
  const saved = card.storedBaseUrl !== null;
  const test = lastTest?.baseUrl === card.baseUrl && lastTest.apiKey === apiKey ? lastTest : null;
  const title = card.name || 'New endpoint';

  const handleTest = async () => {
    const baseUrl = normalizeBaseUrl(card.baseUrl);
    if (baseUrl === null) return;
    const started: ConnectionTest = {
      baseUrl: card.baseUrl, apiKey, status: 'testing', message: 'Testing...',
    };
    setLastTest(started);

    let result: Pick<ConnectionTest, 'status' | 'message'>;
    try {
      // A provider of its own: nothing is registered or saved
      const provider = new OpenAICompatibleProvider({ name: card.name || 'the endpoint', baseUrl });
      const count = await provider.refreshModels(apiKey.trim());
      result = { status: 'valid', message: connectedMessage(count) };
    } catch (error) {
      result = { status: 'invalid', message: error instanceof Error ? error.message : 'The test failed.' };
    }
    // A later test may have started since
    setLastTest((current) => (current === started ? { ...started, ...result } : current));
  };

  return (
    <div role="group" aria-label={title} className="space-y-3 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate font-medium">{title}</span>
        <Button
          onClick={() => onRemove(card.id)}
          variant="ghost"
          size="sm"
          aria-label={`Remove ${title}`}
        >
          Remove
        </Button>
      </div>

      <TextField
        label="Name"
        placeholder="openrouter"
        value={card.name}
        problem={problems.name}
        disabled={saved}
        autoFocus={!saved}
        onChange={(e) => onChange(card.id, { name: e.target.value })}
      />
      <TextField
        label="Base URL"
        placeholder="https://openrouter.ai/api/v1"
        value={card.baseUrl}
        problem={problems.baseUrl}
        onChange={(e) => onChange(card.id, { baseUrl: e.target.value })}
      />
      <div className="space-y-1.5">
        <TextField
          label="API key (optional)"
          type="password"
          value={apiKey}
          onChange={(e) => onChange(card.id, withKey(card, e.target.value))}
        />
        {note && <p role="status" className="text-xs text-muted-foreground">{note}</p>}
        <p className="text-xs text-muted-foreground">
          Stored in this browser only. Clear the field and save to remove the key.
        </p>
      </div>
      <div className="grid gap-1.5">
        <span className="text-xs text-muted-foreground">Default model (optional)</span>
        <ModelPicker
          value={card.defaultModel}
          onChange={(defaultModel) => onChange(card.id, { defaultModel })}
          ariaLabel={`Default model of ${title}`}
          onlyProvider={suggestionProvider(card)}
        />
        {modelHint && <p role="status" className="text-xs text-muted-foreground">{modelHint}</p>}
      </div>

      <div className="flex items-start gap-3">
        <Button
          onClick={handleTest}
          disabled={test?.status === 'testing' || problems.baseUrl !== null}
          variant="outline"
          aria-label={`Test ${title}`}
        >
          Test
        </Button>
        <div role="status" className="min-w-0 flex-1 py-1.5 text-sm">
          {test && (
            <div
              className={`flex items-start gap-2 ${
                { testing: 'text-muted-foreground', valid: 'text-success', invalid: 'text-destructive' }[test.status]
              }`}
            >
              {test.status === 'testing' && <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" />}
              {test.status === 'valid' && <CheckCircle2 className="mt-0.5 size-4 shrink-0" />}
              {test.status === 'invalid' && <XCircle className="mt-0.5 size-4 shrink-0" />}
              <span className="min-w-0 break-words">{test.message}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
