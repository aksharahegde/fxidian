import type { SelectionAttachment, SessionSeed } from '../backend/types';
import type { ToolName } from '../tools/names';

export interface StoredTool {
  callId: string;
  name: ToolName;
  target?: string;
  outcome: 'done' | 'applied' | 'rejected' | 'error';
}

export interface StoredMessage {
  role: 'user' | 'assistant';
  time: Date;
  model?: string;
  text: string;
  tools: StoredTool[];
  selection?: SelectionAttachment;
}

export interface StoredChat {
  id: string;
  title: string;
  model: string;
  created: Date;
  updated: Date;
  context: string | null;
  messages: StoredMessage[];
  extra?: { frontmatter: Record<string, unknown>; preamble: string };
}

export interface ChatStore {
  list(): Promise<ChatSummary[]>;
  load(id: string): Promise<StoredChat>;
  save(chat: StoredChat): Promise<void>;
  remove(id: string): Promise<void>;
  seedFor(id: string): Promise<SessionSeed>;
  writeCheckpoint(id: string, bytes: Uint8Array): Promise<void>;
}

export interface ChatSummary {
  id: string;
  title: string;
  model: string;
  updated: Date;
  path: string;
  readable: boolean;
}
