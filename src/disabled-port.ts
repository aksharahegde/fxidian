import { Emitter } from './chat/emitter';
import type { ChatSnapshot, ChatViewEvent } from './chat/events';
import type { ChatControllerPort } from './chat/port';
import { initialSnapshot } from './chat/snapshot';

export class DisabledPort implements ChatControllerPort {
  readonly events = new Emitter<ChatViewEvent>();

  snapshot(): ChatSnapshot {
    return { ...initialSnapshot(), status: 'disabled', reason: 'jspi', messages: [] };
  }

  send = (): Promise<void> => Promise.resolve();
  stop = (): void => undefined;
  newChat = (): Promise<void> => Promise.resolve();
  loadChat = (): Promise<void> => Promise.resolve();
  retry = (): Promise<void> => Promise.resolve();
  setModel = (): Promise<void> => Promise.resolve();
  setActiveNote = (): void => undefined;
  setIncludeNote = (): void => undefined;
  attachSelection = (): void => undefined;
  refreshModels = (): Promise<void> => Promise.resolve();
  preload = (): void => undefined;
}
