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

const SEPARATOR = '\n\n';
const CONTEXT_SHARE = 0.4;

const headFor = (dropped: boolean): string => (dropped ? [HEADER, OMITTED].join('\n') : HEADER);
const bytesOf = (text: string): number => encoder.encode(text).length;

export function renderTranscript(messages: StoredMessage[], limits: SeedLimits): string {
  const blocks = messages.map(renderMessage);
  const sizes = blocks.map((b) => ({ bytes: bytesOf(b) + SEPARATOR.length, chars: b.length + SEPARATOR.length }));
  let bytes = 0;
  let chars = 0;
  let start = blocks.length;
  for (let i = blocks.length - 1; i >= 0; i--) {
    const size = sizes[i];
    if (!size) break;
    const head = headFor(i > 0);
    const nextBytes = bytes + size.bytes;
    const nextChars = chars + size.chars;
    if (bytesOf(head) + nextBytes > limits.maxBytes) break;
    if (Math.ceil((head.length + nextChars) / 4) > limits.maxTokens) break;
    bytes = nextBytes;
    chars = nextChars;
    start = i;
  }
  if (start === blocks.length) return '';
  return [headFor(start > 0), ...blocks.slice(start)].join(SEPARATOR);
}

export function seedLimits(contextTokens: number | null, otherInstructionsBytes: number): SeedLimits {
  return {
    maxBytes: Math.max(0, INSTRUCTIONS_BUDGET - otherInstructionsBytes - SAFETY_MARGIN),
    maxTokens: Math.floor((contextTokens ?? DEFAULT_CONTEXT_TOKENS) * CONTEXT_SHARE),
  };
}
