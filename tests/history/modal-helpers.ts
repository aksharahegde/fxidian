import { vi } from 'vitest';
import type { App } from 'obsidian';
import { HistoryModal } from '../../src/history/history-modal';
import type { ChatStore, ChatSummary } from '../../src/history/types';

export const app = {} as unknown as App;
export const summary = (id: string, day: number, over: Partial<ChatSummary> = {}): ChatSummary => ({
  id,
  title: 'Chat ' + id,
  model: 'qwen3:8b',
  updated: new Date(2026, 11, day, 15, 40),
  path: `fxidian-chats/${id}.md`,
  readable: true,
  ...over,
});
export const tick = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

export interface Harness {
  modal: HistoryModal;
  list: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  openChat: ReturnType<typeof vi.fn>;
  openFile: ReturnType<typeof vi.fn>;
  deleted: ReturnType<typeof vi.fn>;
}
export async function setup(items: ChatSummary[]): Promise<Harness> {
  const list = vi.fn().mockResolvedValue(items);
  const remove = vi.fn().mockResolvedValue(undefined);
  const store = { list, remove } as unknown as ChatStore;
  const openChat = vi.fn();
  const openFile = vi.fn();
  const deleted = vi.fn();
  const modal = new HistoryModal(app, store, openChat, openFile, deleted);
  modal.open();
  await tick();
  return { modal, list, remove, openChat, openFile, deleted };
}
export const press = (h: Harness, key: string): void => {
  (h.modal.scope as unknown as { trigger(k: string, m: string[]): void }).trigger(key, ['Shift']);
};
export const button = (label: string): HTMLElement => {
  const found = [...document.body.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === label);
  if (!found) throw new Error('missing button ' + label);
  return found;
};
export const rows = (): HTMLElement[] => [...document.body.querySelectorAll<HTMLElement>('.suggestion-item')];
