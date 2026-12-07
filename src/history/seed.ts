import type { StoredMessage } from './types';

export interface SeedLimits {
  maxBytes: number;
  maxTokens: number;
}

const HEADER = 'Previous conversation (most recent last):';
const OMITTED = '(Earlier messages omitted.)';
const INSTRUCTIONS_BUDGET = 65536;
const SAFETY_MARGIN = 256;
const DEFAULT_CONTEXT_TOKENS = 8192;
const encoder = new TextEncoder();

function renderMessage(message: StoredMessage): string {
  const lines: string[] = [];
  if (message.selection) {
    lines.push(`User (selection from ${message.selection.notePath}): ${message.selection.text}`);
  }
  lines.push(`${message.role === 'user' ? 'User' : 'Assistant'}: ${message.text}`);
  for (const tool of message.tools) {
    const target = tool.target ? ` ${tool.target}` : '';
    lines.push(`[tool ${tool.name}${target}: ${tool.outcome}]`);
  }
  return lines.join('\n');
}

function assemble(blocks: string[], dropped: boolean): string {
  const head = dropped ? [HEADER, OMITTED] : [HEADER];
  return [head.join('\n'), ...blocks].join('\n\n');
}

function fits(text: string, limits: SeedLimits): boolean {
  return (
    encoder.encode(text).length <= limits.maxBytes &&
    Math.ceil(text.length / 4) <= limits.maxTokens
  );
}

export function renderTranscript(messages: StoredMessage[], limits: SeedLimits): string {
  const blocks = messages.map(renderMessage);
  let start = 0;
  let text = assemble(blocks, false);
  while (start < blocks.length && !fits(text, limits)) {
    start += 1;
    text = assemble(blocks.slice(start), true);
  }
  return text;
}

export function seedLimits(contextTokens: number | null, otherInstructionsBytes: number): SeedLimits {
  return {
    maxBytes: INSTRUCTIONS_BUDGET - otherInstructionsBytes - SAFETY_MARGIN,
    maxTokens: Math.floor((contextTokens ?? DEFAULT_CONTEXT_TOKENS) * 0.5),
  };
}
