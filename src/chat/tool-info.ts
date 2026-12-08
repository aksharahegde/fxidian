import { WRITE_TOOLS } from '../tools/names';
import type { ToolName } from '../tools/names';

export function toolErrorText(name: ToolName, content: string | undefined): string | undefined {
  if (content === undefined || content.trim() === '') return undefined;
  try {
    const parsed: unknown = JSON.parse(content);
    if (typeof parsed === 'object' && parsed !== null) {
      const { error } = parsed as { error?: unknown };
      return typeof error === 'string' ? error : undefined;
    }
  } catch {
    // plain text content falls through
  }
  return WRITE_TOOLS.includes(name) ? undefined : content;
}

export function inputSummary(name: ToolName, input: unknown): string | undefined {
  if (name !== 'edit_note' || typeof input !== 'object' || input === null) return undefined;
  const { edits } = input as { edits?: unknown };
  if (!Array.isArray(edits)) return undefined;
  return `${String(edits.length)} ${edits.length === 1 ? 'edit' : 'edits'}`;
}
