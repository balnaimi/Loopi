import type { LocaleMeta } from '@shared/types';

export interface LocalePack {
  code: string;
  meta: LocaleMeta;
  messages: Record<string, string>;
}

type MessageTree = Record<string, unknown>;

function flatten(
  input: MessageTree,
  prefix = '',
  output: Record<string, string> = {},
): Record<string, string> {
  for (const [key, value] of Object.entries(input)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      output[fullKey] = value;
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      flatten(value as MessageTree, fullKey, output);
    }
  }
  return output;
}

export function makeLocalePack(code: string, raw: MessageTree): LocalePack {
  const messages = flatten(raw);
  const meta: LocaleMeta = {
    languageName: messages['meta.languageName'] || code,
    direction: messages['meta.direction'] === 'rtl' ? 'rtl' : 'ltr',
  };
  return { code, meta, messages };
}

let activeMessages: Record<string, string> = {};
let fallbackMessages: Record<string, string> = {};

export function setCoreLocales(active: LocalePack | null, fallback: LocalePack | null): void {
  activeMessages = active?.messages ?? {};
  fallbackMessages = fallback?.messages ?? {};
}

export function translate(key: string, params?: Record<string, string | number>): string {
  const template = activeMessages[key] ?? fallbackMessages[key] ?? key;
  if (!params) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

export function hasTranslation(key: string): boolean {
  return key in activeMessages || key in fallbackMessages;
}
