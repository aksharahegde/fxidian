import type { Emitter } from './emitter';
import type { ChatSnapshot, ChatViewEvent, SelectionAttachment } from './events';

export interface ChatControllerPort {
  readonly events: Emitter<ChatViewEvent>;
  snapshot(): ChatSnapshot;
  send(text: string): Promise<void>;
  stop(): void;
  newChat(): Promise<void>;
  loadChat(id: string): Promise<void>;
  retry(): Promise<void>;
  setModel(id: string): Promise<void>;
  setActiveNote(path: string | null): void;
  setIncludeNote(include: boolean): void;
  attachSelection(sel: SelectionAttachment | null): void;
  refreshModels(): Promise<void>;
  preload(): void;
}
