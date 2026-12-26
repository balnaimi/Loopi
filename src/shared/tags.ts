export const MAX_LOOP_TAGS = 6;
export const MAX_TAG_LENGTH = 24;

export function normalizeTag(value: string): string {
  return value
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TAG_LENGTH)
    .trim();
}

export function normalizeTags(values: readonly unknown[]): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const tag = normalizeTag(value);
    if (!tag) continue;
    const key = tag.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= MAX_LOOP_TAGS) break;
  }
  return tags;
}

export function parseTagInput(text: string): string[] {
  return normalizeTags(text.split(/[,\u060C;\n]/));
}
