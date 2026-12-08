import type { ChatStore, StoredChat } from '../history/types';

export type FetchedChat = { chat: StoredChat } | { error: unknown };

export async function fetchChat(store: Pick<ChatStore, 'load'>, id: string, turnActive: () => boolean): Promise<FetchedChat | null> {
  let fetched: FetchedChat;
  try {
    fetched = { chat: await store.load(id) };
  } catch (error) {
    fetched = { error };
  }
  return turnActive() ? null : fetched;
}
