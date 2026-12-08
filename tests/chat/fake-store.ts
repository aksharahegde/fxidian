import type { SessionSeed } from '../../src/backend/types';
import type { ChatStore, ChatSummary, StoredChat } from '../../src/history/types';

export class FakeStore implements ChatStore {
  chats = new Map<string, StoredChat>();
  saves: StoredChat[] = [];
  checkpoints: Array<{ id: string; bytes: Uint8Array }> = [];
  seeds: string[] = [];
  loads: string[] = [];
  seedError: Error | null = null;
  saveError: Error | null = null;
  seed: SessionSeed = { kind: 'transcript', messages: [] };

  list(): Promise<ChatSummary[]> {
    return Promise.resolve([]);
  }

  load(id: string): Promise<StoredChat> {
    this.loads.push(id);
    const chat = this.chats.get(id);
    return chat ? Promise.resolve(chat) : Promise.reject(new Error(`Chat not found: ${id}`));
  }

  save(chat: StoredChat): Promise<void> {
    if (this.saveError) return Promise.reject(this.saveError);
    this.saves.push(chat);
    this.chats.set(chat.id, chat);
    return Promise.resolve();
  }

  remove(): Promise<void> {
    return Promise.resolve();
  }

  seedFor(id: string): Promise<SessionSeed> {
    this.seeds.push(id);
    if (this.seedError) return Promise.reject(this.seedError);
    return Promise.resolve(this.seed);
  }

  writeCheckpoint(id: string, bytes: Uint8Array): Promise<void> {
    this.checkpoints.push({ id, bytes });
    return Promise.resolve();
  }
}
