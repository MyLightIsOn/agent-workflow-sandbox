import { describe, it, expect } from 'vitest';
import { isPlaceholderKey, cleanEnvValue } from '@/lib/storage/api-keys';

describe('isPlaceholderKey', () => {
  it.each([
    '', '   ', undefined, null,
    'sk-...', 'sk-ant-...', 'AI...', 'BSA...', 'sk-…',
    '<your key>', 'your-api-key-here', 'YOUR_KEY', 'your_openai_api_key',
    'xxx', 'XXXXXXXX', 'changeme', 'placeholder',
  ])('treats %j as a placeholder', (value) => {
    expect(isPlaceholderKey(value)).toBe(true);
  });

  it.each([
    'sk-proj-AbC123dEf456GhI789',
    'sk-ant-api03-AbC123_dEf-456',
    'AIzaSyA1b2C3d4E5f6G7h8',
    'BSAabc123DEF456',
    'http://localhost:11434',
  ])('treats %j as a real value', (value) => {
    expect(isPlaceholderKey(value)).toBe(false);
  });
});

describe('cleanEnvValue', () => {
  it('returns an empty string for unset and placeholder values', () => {
    expect(cleanEnvValue(undefined)).toBe('');
    expect(cleanEnvValue('sk-...')).toBe('');
  });

  it('trims real values', () => {
    expect(cleanEnvValue('  sk-proj-AbC123  ')).toBe('sk-proj-AbC123');
  });
});
