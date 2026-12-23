import { vi } from 'vitest';
import { Emitter } from '../../src/chat/emitter';
import type { ChatSnapshot, ChatViewEvent, UiMessage } from '../../src/chat/events';
import type { ChatControllerPort } from '../../src/chat/port';

export class CountingEmitter extends Emitter<ChatViewEvent> {
  count = 0;

  override on<T extends ChatViewEvent['type']>(
    type: T,
    fn: (e: Extract<ChatViewEvent, { type: T }>) => void,
  ): () => void {
    this.count += 1;
    const off = super.on(type, fn);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      this.count -= 1;
      off();
    };
  }
}

export function makeSnapshot(over: Partial<ChatSnapshot> = {}): ChatSnapshot {
  return {
    status: 'idle',
    models: [],
    selected: null,
    modelHint: null,
    context: { path: null, include: true },
    selection: null,
    banner: null,
    reason: null,
    messages: [],
    ...over,
  };
}

export function textMessage(id: string, role: 'user' | 'assistant', text: string): UiMessage {
  return { id, role, createdAt: new Date(0), parts: [{ kind: 'text', text }] };
}

export class FakePort implements ChatControllerPort {
  readonly events = new CountingEmitter();
  snap: ChatSnapshot;
  send = vi.fn(() => Promise.resolve());
  stop = vi.fn();
  newChat = vi.fn(() => Promise.resolve());
  loadChat = vi.fn(() => Promise.resolve());
  retry = vi.fn(() => Promise.resolve());
  setModel = vi.fn<(id: string) => Promise<void>>(() => Promise.resolve());
  setActiveNote = vi.fn();
  setIncludeNote = vi.fn();
  attachSelection = vi.fn();
  refreshModels = vi.fn(() => Promise.resolve());
  preload = vi.fn();

  constructor(over: Partial<ChatSnapshot> = {}) {
    this.snap = makeSnapshot(over);
  }
  snapshot(): ChatSnapshot {
    return this.snap;
  }
}
