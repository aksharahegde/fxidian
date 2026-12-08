import type { StoredMessage } from '../history/types';

export interface SelectionAttachment {
  notePath: string;
  text: string;
}

export interface PromptContext {
  activePath: string | null;
  includeNote: boolean;
  selection?: SelectionAttachment;
}

export type ChatEvent =
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string }
  | { type: 'tool_start'; id: string; name: string; input?: unknown }
  | { type: 'tool_end'; id: string; name: string; isError: boolean; content?: string }
  | { type: 'done'; stopReason: string };

export type SessionSeed =
  | { kind: 'checkpoint'; bytes: Uint8Array; fallback: StoredMessage[] }
  | { kind: 'transcript'; messages: StoredMessage[] };

export interface ChatBackend {
  send(text: string, ctx: PromptContext, signal: AbortSignal): AsyncIterable<ChatEvent>;
  setModel(id: string): Promise<void>;
  reset(seed: SessionSeed | undefined, sessionId: string): Promise<void>;
  checkpoint(): Promise<Uint8Array>;
  close(): Promise<void>;
}
