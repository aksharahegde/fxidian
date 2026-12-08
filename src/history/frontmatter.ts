import { parseYaml, stringifyYaml } from 'obsidian';
import { z } from 'zod';

const isoDate = z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'must be an ISO date');

const schema = z.object({
  fxidian: z.literal('chat'),
  id: z.string().min(1),
  title: z.string(),
  model: z.string(),
  created: isoDate,
  updated: isoDate,
  context: z.string().nullable().default(null),
  tags: z.union([z.array(z.string()), z.string()]).optional(),
});

const KNOWN_KEYS = new Set(['fxidian', 'id', 'title', 'model', 'created', 'updated', 'context']);
export const CHAT_TAG = 'fxidian-chat';

export type ChatFrontmatter = z.infer<typeof schema>;

const FENCE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

export function mergeTags(user: unknown): string[] {
  const list = typeof user === 'string' ? user.split(/[\s,]+/) : Array.isArray(user) ? user : [];
  const tags = list.filter((t): t is string => typeof t === 'string' && t !== '');
  return [...new Set([...tags, CHAT_TAG])];
}

export function buildFrontmatter(
  meta: Omit<ChatFrontmatter, 'fxidian' | 'tags'>,
  extra: Record<string, unknown> = {},
): string {
  const others = Object.fromEntries(Object.entries(extra).filter(([k]) => !KNOWN_KEYS.has(k) && k !== 'tags'));
  const yaml = stringifyYaml({ fxidian: 'chat', ...meta, tags: mergeTags(extra.tags), ...others });
  return `---\n${yaml.trimEnd()}\n---\n`;
}

function extraFrontmatter(raw: unknown, tags: ChatFrontmatter['tags']): Record<string, unknown> {
  const extra: Record<string, unknown> = {};
  if (typeof raw === 'object' && raw !== null) {
    for (const [key, value] of Object.entries(raw)) {
      if (!KNOWN_KEYS.has(key) && key !== 'tags') extra[key] = value;
    }
  }
  const merged = mergeTags(tags);
  if (merged.length > 1) extra.tags = merged;
  return extra;
}

export type FrontmatterResult =
  | { ok: true; meta: ChatFrontmatter; extra: Record<string, unknown>; body: string }
  | { ok: false; error: string };

export function readFrontmatter(text: string): FrontmatterResult {
  const match = FENCE.exec(text);
  if (!match) return { ok: false, error: 'Missing frontmatter.' };
  let raw: unknown;
  try {
    raw = parseYaml(match[1] ?? '');
  } catch (e) {
    return { ok: false, error: `Invalid frontmatter YAML: ${e instanceof Error ? e.message : String(e)}` };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path.join('.') || 'frontmatter';
    return { ok: false, error: `Invalid ${field}: ${issue?.message ?? 'invalid'}` };
  }
  return {
    ok: true,
    meta: parsed.data,
    extra: extraFrontmatter(raw, parsed.data.tags),
    body: text.slice(match[0].length),
  };
}
