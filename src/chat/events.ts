import type { SelectionAttachment } from '../backend/types';
import type { ToolName } from '../tools/names';

export type { SelectionAttachment } from '../backend/types';

export type ChatStatus = 'idle' | 'generating' | 'disabled';
export type ToolStatus = 'running' | 'awaiting-approval' | 'done' | 'applied' | 'rejected' | 'error';

export interface ToolPillState {
  callId: string;
  name: ToolName;
  target?: string;
  status: ToolStatus;
  detail?: string;
  error?: string;
}

export type UiPart = { kind: 'text'; text: string } | { kind: 'reasoning'; text: string } | { kind: 'tool'; tool: ToolPillState };

export interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  createdAt: Date;
  model?: string;
  parts: UiPart[];
  selection?: SelectionAttachment;
  outcome?: 'complete' | 'stopped' | 'error';
  error?: string;
}

export interface ModelOption {
  id: string;
  label: string;
  supportsTools: boolean;
}

export type BannerAction = 'retry' | 'open-settings';

export interface Banner {
  kind: 'error' | 'warning';
  message: string;
  code?: string;
  hint?: string;
  actions: BannerAction[];
}

export interface ContextState {
  path: string | null;
  include: boolean;
}

export type ChatViewEvent =
  | { type: 'status'; status: ChatStatus; reason?: string }
  | { type: 'models'; models: ModelOption[]; selected: string | null }
  | { type: 'model-hint'; text: string | null }
  | { type: 'context'; context: ContextState }
  | { type: 'selection'; selection: SelectionAttachment | null }
  | { type: 'banner'; banner: Banner | null }
  | { type: 'chat-loaded'; messages: UiMessage[] }
  | { type: 'message-added'; message: UiMessage }
  | { type: 'text-delta'; messageId: string; delta: string }
  | { type: 'reasoning-delta'; messageId: string; delta: string }
  | { type: 'tool'; messageId: string; tool: ToolPillState }
  | { type: 'turn-ended'; messageId: string; outcome: 'complete' | 'stopped' | 'error'; error?: string }
  | { type: 'announce'; text: string };

export interface ChatSnapshot {
  status: ChatStatus;
  models: ModelOption[];
  selected: string | null;
  modelHint: string | null;
  context: ContextState;
  selection: SelectionAttachment | null;
  banner: Banner | null;
  reason: string | null;
  messages: UiMessage[];
}
