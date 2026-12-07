import type { SelectionAttachment } from '../backend/types';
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
}

export interface ChatSummary {
  id: string;
  title: string;
  model: string;
  updated: Date;
  path: string;
  readable: boolean;
}
