import { chatTitle } from '../history/filenames';
import type { StoredChat } from '../history/types';
import type { ControllerDeps } from './controller-deps';
import type { ChatViewEvent, SelectionAttachment } from './events';
import type { MessageState } from './message-state';
import type { ModelCoordinator } from './models';
import { fromStored, messageText, toStored, toStoredMessages } from './session';
import type { SnapshotFields } from './snapshot';

export interface SessionHost {
  deps: ControllerDeps;
  state: MessageState;
  snap: SnapshotFields;
  models: ModelCoordinator;
  emit: (e: ChatViewEvent) => void;
  reset: () => void;
}

const reason = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export class ChatSessions {
  id: string;
  private created: Date;
  private title: string | null = null;
  private extra: StoredChat['extra'];
  private needsSeed = false;
  private registered = false;
  private lastGood: Uint8Array | null = null;

  constructor(private readonly h: SessionHost) {
    this.id = h.deps.newId();
    this.created = h.deps.now();
  }

  async fresh(): Promise<void> {
    const id = this.h.deps.newId();
    try {
      await this.h.deps.backend.reset(undefined, id);
    } catch (err) {
      this.h.deps.notify(`Couldn't start new chat: ${reason(err)}`);
      return;
    }
    this.adopt(id, this.h.deps.now(), null, undefined);
    this.registered = this.needsSeed = false;
    this.h.reset();
    this.h.emit({ type: 'chat-loaded', messages: [] });
  }

  async resume(): Promise<void> {
    const id = this.h.deps.lastChatId.get();
    if (id === null) return;
    try {
      this.open(await this.h.deps.store.load(id));
    } catch {
      await this.h.deps.lastChatId.set(null);
      this.h.emit({ type: 'chat-loaded', messages: [] });
    }
  }

  async load(id: string): Promise<void> {
    let chat: StoredChat;
    try {
      chat = await this.h.deps.store.load(id);
    } catch (err) {
      this.h.deps.notify(`Couldn't open chat: ${reason(err)}`);
      return;
    }
    this.open(chat);
    await this.h.deps.lastChatId.set(chat.id);
    await this.h.models.restore(chat.model);
  }

  private adopt(id: string, created: Date, title: string | null, extra: StoredChat['extra']): void {
    this.id = id;
    this.created = created;
    this.title = title;
    this.extra = extra;
    this.lastGood = null;
  }

  private open(chat: StoredChat): void {
    this.adopt(chat.id, chat.created, chat.title, chat.extra);
    this.registered = true;
    this.needsSeed = true;
    this.h.reset();
    this.h.emit({ type: 'chat-loaded', messages: fromStored(chat) });
  }

  async beforeSend(): Promise<boolean> {
    if (!this.needsSeed) return true;
    try {
      await this.h.deps.backend.reset(await this.h.deps.store.seedFor(this.id), this.id);
      this.needsSeed = false;
      return true;
    } catch (err) {
      this.h.deps.notify(`Couldn't restore chat: ${reason(err)}`);
      return false;
    }
  }

  async persist(): Promise<void> {
    const { deps, state, snap } = this.h;
    if (!deps.settings().autosave) return;
    const first = state.messages.find((m) => m.role === 'user');
    if (first === undefined) return;
    this.title ??= chatTitle(messageText(first));
    const chat = toStored(state.messages, {
      id: this.id,
      title: this.title,
      model: snap.selected ?? deps.settings().defaultModel,
      created: this.created,
      updated: deps.now(),
      context: snap.context.path,
      extra: this.extra,
    });
    try {
      await deps.store.save(chat);
      if (!this.registered) {
        await deps.lastChatId.set(this.id);
        this.registered = true;
      }
      const bytes = await deps.backend.checkpoint();
      await deps.store.writeCheckpoint(this.id, bytes);
      this.lastGood = bytes;
    } catch (err) {
      deps.notify(`Couldn't save chat: ${reason(err)}`);
    }
  }

  async rewind(): Promise<{ text: string; selection: SelectionAttachment | null } | null> {
    const { messages } = this.h.state;
    const reply = messages.at(-1);
    const prompt = messages.at(-2);
    if (reply?.role !== 'assistant' || reply.outcome !== 'error' || prompt?.role !== 'user') return null;
    const kept = messages.slice(0, -2);
    const transcript = toStoredMessages(kept);
    const seed = this.lastGood
      ? { kind: 'checkpoint' as const, bytes: this.lastGood, fallback: transcript }
      : { kind: 'transcript' as const, messages: transcript };
    try {
      await this.h.deps.backend.reset(seed, this.id);
    } catch (err) {
      this.h.deps.notify(`Couldn't retry: ${reason(err)}`);
      return null;
    }
    this.needsSeed = false;
    this.h.emit({ type: 'chat-loaded', messages: kept });
    return { text: messageText(prompt), selection: prompt.selection ?? null };
  }
}
