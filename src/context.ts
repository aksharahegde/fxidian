import type { App } from 'obsidian';
import type { PromptContext } from './backend/types';

const NOTE_CHAR_RATIO = 0.4 * 4;
const TRUNCATION_LINE = '[Note truncated. Use read_note for the rest.]';

function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return `${(hash >>> 0).toString(16)}:${String(text.length)}`;
}

export class NoteAttachmentTracker {
  private last: { path: string; hash: string } | null = null;

  changed(path: string, content: string): boolean {
    const hash = hashText(content);
    const same = this.last?.path === path && this.last.hash === hash;
    this.last = { path, hash };
    return !same;
  }

  reset(): void {
    this.last = null;
  }
}

export function buildPrompt(args: {
  text: string;
  ctx: PromptContext;
  noteContent: string | null;
  contextTokens: number;
  noteUnchanged?: boolean;
}): string {
  const { text, ctx, noteContent, contextTokens, noteUnchanged } = args;
  const blocks: string[] = [];
  if (ctx.includeNote && ctx.activePath && noteContent !== null) {
    if (noteUnchanged) {
      blocks.push(`Active note: ${ctx.activePath} (unchanged since last message)`);
    } else {
      const limit = Math.floor(contextTokens * NOTE_CHAR_RATIO);
      const cut = noteContent.length > limit;
      const body = cut ? noteContent.slice(0, limit) + '\n' + TRUNCATION_LINE : noteContent;
      blocks.push(`Active note: ${ctx.activePath}\n\n${body}`);
    }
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
  tracker: NoteAttachmentTracker,
): Promise<string> {
  let noteContent: string | null = null;
  let noteUnchanged = false;
  if (ctx.includeNote && ctx.activePath) {
    const file = app.vault.getFileByPath(ctx.activePath);
    if (file) {
      noteContent = await app.vault.cachedRead(file);
      noteUnchanged = !tracker.changed(ctx.activePath, noteContent);
    }
  }
  return buildPrompt({ text, ctx, noteContent, contextTokens, noteUnchanged });
}
