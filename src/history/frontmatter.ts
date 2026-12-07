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
  tags: z.array(z.string()).optional(),
});

export type ChatFrontmatter = z.infer<typeof schema>;

const FENCE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

export function buildFrontmatter(meta: Omit<ChatFrontmatter, 'fxidian' | 'tags'>): string {
  const yaml = stringifyYaml({ fxidian: 'chat', ...meta, tags: ['fxidian-chat'] });
  return `---\n${yaml.trimEnd()}\n---\n`;
}

export type FrontmatterResult =
  | { ok: true; meta: ChatFrontmatter; body: string }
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
  return { ok: true, meta: parsed.data, body: text.slice(match[0].length) };
}
