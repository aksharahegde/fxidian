import { createPatch, OMIT_HEADERS } from 'diff';
import type { App } from 'obsidian';
import type { PromptContext } from './backend/types';

const NOTE_CHAR_RATIO = 0.4 * 4;
const MAX_PATCH_EDITS = 1000;
const TRUNCATION_LINE = '[Note truncated. Use read_note for the rest.]';

const RECOVER_HINT = 'If its text is missing above, call get_active_note.';

interface Attached {
  path: string;
  content: string;
  body: string;
  blocks: string[];
}

function truncate(content: string, contextTokens: number): string {
  const limit = Math.floor(contextTokens * NOTE_CHAR_RATIO);
  return content.length > limit ? content.slice(0, limit) + '\n' + TRUNCATION_LINE : content;
}

/** Null when a diff would not be clearly smaller than the note itself. */
function notePatch(path: string, before: string, after: string): string | null {
  const patch = createPatch(path, before, after, undefined, undefined, {
    context: 1,
    maxEditLength: MAX_PATCH_EDITS,
    headerOptions: OMIT_HEADERS,
  });
  return patch !== undefined && patch.length < after.length / 2 ? patch.trimEnd() : null;
}

/** Remembers what the model has been shown of the active note, so later turns send only what changed. */
export class NoteAttachmentTracker {
  private last: Attached | null = null;

  attach(path: string, content: string, contextTokens: number): string {
    const last = this.last?.path === path ? this.last : null;
    if (last?.content === content) return `Active note: ${path} (unchanged since last message. ${RECOVER_HINT})`;
    const body = truncate(content, contextTokens);
    if (last) {
      const block = this.editBlock(last, body);
      if (block !== null) {
        this.last = { path, content, body, blocks: [...last.blocks, block] };
        return block;
      }
    }
    const block = `Active note: ${path}\n\n${body}`;
    this.last = { path, content, body, blocks: [block] };
    return block;
  }

  private editBlock(last: Attached, body: string): string | null {
    const head = `Active note: ${last.path}`;
    if (body === last.body) return `${head} (edited only past the truncated part. Use read_note to see it.)`;
    const patch = notePatch(last.path, last.body, body);
    return patch === null ? null : `${head} (edited since last message, diff below. ${RECOVER_HINT})\n\n${patch}`;
  }

  /** libfx compacts long chats without an event; forget the note once a request no longer carries all of it. */
  observeRequest(rawBody: string): void {
    if (!this.last) return;
    let contents: string[];
    try {
      const { messages } = JSON.parse(rawBody) as { messages: { content?: unknown }[] };
      contents = messages.flatMap((m) => (typeof m.content === 'string' ? [m.content] : []));
    } catch {
      this.reset();
      return;
    }
    if (!this.last.blocks.every((block) => contents.some((c) => c.includes(block)))) this.reset();
  }

  reset(): void {
    this.last = null;
  }
}

export function buildPrompt(args: { text: string; ctx: PromptContext; noteBlock: string | null }): string {
  const { text, ctx, noteBlock } = args;
  const blocks: string[] = [];
  if (noteBlock !== null) blocks.push(noteBlock);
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
  let noteBlock: string | null = null;
  if (ctx.includeNote && ctx.activePath) {
    const file = app.vault.getFileByPath(ctx.activePath);
    if (file) noteBlock = tracker.attach(ctx.activePath, await app.vault.cachedRead(file), contextTokens);
  }
  return buildPrompt({ text, ctx, noteBlock });
}
