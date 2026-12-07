import type { App } from 'obsidian';
import type { PromptContext } from './backend/types';

const NOTE_CHAR_RATIO = 0.6 * 4;
const TRUNCATION_LINE = '[Note truncated. Use read_note for the rest.]';

export function buildPrompt(args: {
  text: string;
  ctx: PromptContext;
  noteContent: string | null;
  contextTokens: number;
}): string {
  const { text, ctx, noteContent, contextTokens } = args;
  const blocks: string[] = [];
  if (ctx.includeNote && ctx.activePath && noteContent !== null) {
    const limit = Math.floor(contextTokens * NOTE_CHAR_RATIO);
    const cut = noteContent.length > limit;
    const body = cut ? noteContent.slice(0, limit) + '\n' + TRUNCATION_LINE : noteContent;
    blocks.push(`Active note: ${ctx.activePath}\n\n${body}`);
  }
  if (ctx.selection) {
    const quoted = ctx.selection.text
      .split('\n')
      .map((line) => '> ' + line)
      .join('\n');
    blocks.push(`Selected text from ${ctx.selection.notePath}:\n${quoted}`);
  }
  blocks.push(`User: ${text}`);
  return blocks.join('\n\n');
}

export async function resolvePrompt(
  app: App,
  text: string,
  ctx: PromptContext,
  contextTokens: number,
): Promise<string> {
  let noteContent: string | null = null;
  if (ctx.includeNote && ctx.activePath) {
    const file = app.vault.getFileByPath(ctx.activePath);
    if (file) noteContent = await app.vault.cachedRead(file);
  }
  return buildPrompt({ text, ctx, noteContent, contextTokens });
}
