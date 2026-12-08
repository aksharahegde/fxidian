import { chatTitle } from '../history/filenames';
import type { StoredChat } from '../history/types';
import type { ControllerDeps } from './controller-deps';
import type { ChatViewEvent, SelectionAttachment } from './events';
import type { MessageState } from './message-state';
import type { ModelCoordinator } from './models';
import { errorReason, fromStored, messageText, toStored } from './session';
import { rewindChat } from './session-rewind';
import { fetchChat, type FetchedChat } from './session-load';
import type { SnapshotFields } from './snapshot';

export interface SessionHost {
  deps: ControllerDeps;
  state: MessageState;
  snap: SnapshotFields;
  models: ModelCoordinator;
  emit: (e: ChatViewEvent) => void;
  reset: () => void;
  turnActive: () => boolean;
}

export class SessionManager {
  id: string;
  private created: Date;
  private title: string | null = null;
  private extra: StoredChat['extra'];
  private needsSeed = false;
  private registered = false;
  private lastGood: Uint8Array | null = null;
  loading = false;

  constructor(private readonly h: SessionHost) {
    this.id = h.deps.newId();
    this.created = h.deps.now();
  }

  async fresh(): Promise<boolean> {
    const id = this.h.deps.newId();
    try {
      await this.h.deps.backend.reset(undefined, id);
    } catch (err) {
      this.h.deps.notify(`Couldn't start new chat: ${errorReason(err)}`);
      return false;
    }
    this.adopt(id, this.h.deps.now(), null, undefined);
    this.registered = this.needsSeed = false;
    this.h.reset();
    this.h.emit({ type: 'chat-loaded', messages: [] });
    return true;
  }

  async resume(): Promise<void> {
    const id = this.h.deps.lastChatId.get();
    if (id === null) return;
    const fetched = await this.fetch(id);
    if (fetched === null) return;
    if ('error' in fetched) {
      await this.h.deps.lastChatId.set(null);
      this.h.emit({ type: 'chat-loaded', messages: [] });
      return;
    }
    await this.opened(fetched.chat);
  }

  async load(id: string): Promise<void> {
    const fetched = await this.fetch(id);
    if (fetched === null) return;
    if ('error' in fetched) {
      this.h.deps.notify(`Couldn't open chat: ${errorReason(fetched.error)}`);
      return;
    }
    await this.opened(fetched.chat, true);
  }

  private async fetch(id: string): Promise<FetchedChat | null> {
    this.loading = true;
    const fetched = await fetchChat(this.h.deps.store, id, this.h.turnActive);
    this.loading = false;
    return fetched;
  }

  private async opened(chat: StoredChat, remember = false): Promise<void> {
    this.open(chat);
    if (remember) await this.h.deps.lastChatId.set(chat.id);
    if (!this.h.turnActive()) await this.h.models.restore(chat.model);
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
      this.h.deps.notify(`Couldn't restore chat: ${errorReason(err)}`);
      return false;
    }
  }

  async persist(): Promise<void> {
    const { deps, state, snap } = this.h;
    const first = state.messages.find((m) => m.role === 'user');
    this.lastGood = null;
    if (!deps.settings().autosave || first === undefined) return;
    this.title ??= chatTitle(messageText(first));
    const { id } = this;
    const chat = toStored(state.messages, {
      id, title: this.title, model: snap.selected ?? deps.settings().defaultModel, created: this.created,
      updated: deps.now(), context: snap.context.path, extra: this.extra,
    });
    try {
      await deps.store.save(chat);
      if (!this.registered) await deps.lastChatId.set(id);
      this.registered = true;
    } catch (err) {
      deps.notify(`Couldn't save chat: ${errorReason(err)}`);
      return;
    }
    try {
      const bytes = await deps.backend.checkpoint();
      await deps.store.writeCheckpoint(id, bytes);
      this.lastGood = bytes;
    } catch (err) {
      console.warn('fxidian: checkpoint failed', err);
    }
  }

  async rewind(): Promise<{ text: string; selection: SelectionAttachment | null } | null> {
    const prior = await rewindChat(this.h, this.id, this.lastGood);
    if (prior !== null) this.needsSeed = false;
    return prior;
  }
}
