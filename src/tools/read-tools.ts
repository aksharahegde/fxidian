import { getAllTags } from 'obsidian';
import type { z } from 'zod';
import { CHAT_OFF_LIMITS, isChatLog } from './guards';
import { isInFolder, checkNotePath } from './paths';
import {
  GetActiveNoteInput,
  ReadNoteInput,
  SearchNotesInput,
  toInputSchema,
} from './schemas';
import type { FxHostToolLike, ToolDeps } from './types';

const MAX_CONTENT = 20_000;
const MAX_RESULTS = 10;
const MAX_HEADINGS = 3;

export type ErrorResult = { error: string };

async function readGuarded(deps: ToolDeps, raw: string): Promise<ErrorResult | object> {
  const { app, settings } = deps;
  const checked = checkNotePath(raw, settings().chatFolder, app.vault.configDir);
  if (!checked.ok) return { error: checked.error };
  const file = app.vault.getFileByPath(checked.path);
  if (!file) return { error: `Note not found: ${checked.path}` };
  if (isChatLog(app, file)) return { error: CHAT_OFF_LIMITS };
  const content = await app.vault.cachedRead(file);
  if (content.length <= MAX_CONTENT) return { path: checked.path, content };
  return { path: checked.path, content: content.slice(0, MAX_CONTENT), truncated: true };
}

export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> | ErrorResult {
  const parsed = schema.safeParse(input);
  return parsed.success ? parsed.data : { error: 'Invalid input: ' + parsed.error.message };
}

export const isError = (value: unknown): value is ErrorResult =>
  typeof value === 'object' && value !== null && 'error' in value;

function search(deps: ToolDeps, query: string): object {
  const { app, settings } = deps;
  const terms = query.toLowerCase().split(/\s+/).map((t) => t.replace(/^#/, '')).filter((t) => t !== '');
  const chatFolder = settings().chatFolder;
  const hits: { path: string; score: number; headings: string[] }[] = [];
  for (const file of app.vault.getMarkdownFiles()) {
    if (isInFolder(file.path, chatFolder) || isChatLog(app, file)) continue;
    const cache = app.metadataCache.getFileCache(file);
    const headings = (cache?.headings ?? []).map((h) => h.heading);
    const lowerHeadings = headings.map((h) => h.toLowerCase());
    const tags = (cache ? (getAllTags(cache) ?? []) : []).map((t) => t.replace(/^#/, '').toLowerCase());
    const name = file.basename.toLowerCase();
    let score = 0;
    for (const term of terms) {
      if (name.includes(term)) score += 3;
      if (lowerHeadings.some((h) => h.includes(term))) score += 2;
      if (tags.some((t) => t.includes(term))) score += 2;
    }
    if (score > 0) hits.push({ path: file.path, score, headings: headings.slice(0, MAX_HEADINGS) });
  }
  hits.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  return { results: hits.slice(0, MAX_RESULTS) };
}

export function readTools(deps: ToolDeps): FxHostToolLike[] {
  const getActive: FxHostToolLike = {
    name: 'get_active_note',
    description: 'Get the path and content of the note that was active when the user sent the message.',
    inputSchema: toInputSchema(GetActiveNoteInput),
    idempotent: true,
    execute: async (input) => {
      const args = parseInput(GetActiveNoteInput, input);
      if (isError(args)) return args;
      const path = deps.turn.current?.activePath ?? null;
      if (!path) return { path: null, content: '' };
      return readGuarded(deps, path);
    },
  };
  const read: FxHostToolLike = {
    name: 'read_note',
    description: 'Read a note by vault-relative path. Long notes are truncated.',
    inputSchema: toInputSchema(ReadNoteInput),
    idempotent: true,
    execute: async (input) => {
      const args = parseInput(ReadNoteInput, input);
      return isError(args) ? args : readGuarded(deps, args.path);
    },
  };
  const searchTool: FxHostToolLike = {
    name: 'search_notes',
    description: 'Search note names, headings and tags (not note contents). Multiple words are matched separately and scores add up. Returns the top matches.',
    inputSchema: toInputSchema(SearchNotesInput),
    idempotent: true,
    execute: (input) => {
      const args = parseInput(SearchNotesInput, input);
      return Promise.resolve(isError(args) ? args : search(deps, args.query));
    },
  };
  return [getActive, read, searchTool];
}
