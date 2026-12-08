import { beforeEach, expect, test } from 'vitest';
import { noticeLog } from '../mocks/obsidian';
import { button, press, rows, setup, summary, tick } from './modal-helpers';

beforeEach(() => {
  document.body.empty();
  noticeLog.length = 0;
});

test('items sorted newest first and text is the title', async () => {
  const h = await setup([summary('a', 1), summary('b', 5), summary('c', 3)]);
  expect(h.modal.getItems().map((i) => i.id)).toEqual(['b', 'c', 'a']);
  expect(h.modal.getItemText(summary('a', 1))).toBe('Chat a');
  expect(rows().map((r) => r.querySelector('.fxidian-history-title')?.textContent)).toEqual(['Chat b', 'Chat c', 'Chat a']);
});

test('renders meta line and modal class', async () => {
  await setup([summary('a', 7)]);
  expect(document.body.querySelector('.fxidian-history-modal')).not.toBeNull();
  expect(rows()[0]?.querySelector('.fxidian-history-meta')?.textContent).toBe('Dec 7, 15:40 · qwen3:8b');
});

test('sets placeholder and instructions', async () => {
  const h = await setup([]);
  expect(h.modal.inputEl.placeholder).toBe('Search chats…');
  expect((h.modal as unknown as { instructions: unknown }).instructions).toEqual([
    { command: '↵', purpose: 'open' },
    { command: 'shift ↵', purpose: 'open chat file' },
    { command: 'shift ⌫', purpose: 'delete' },
  ]);
});

test('unreadable item is marked and routes to onOpenFile', async () => {
  const bad = summary('x', 2, { readable: false });
  const h = await setup([bad]);
  expect(rows()[0]?.classList.contains('is-unreadable')).toBe(true);
  expect(rows()[0]?.textContent).toContain('unreadable');
  h.modal.onChooseItem(bad);
  expect(h.openFile).toHaveBeenCalledWith(bad.path);
  expect(h.openChat).not.toHaveBeenCalled();
});

test('readable item routes to onOpenChat', async () => {
  const good = summary('a', 1);
  const h = await setup([good]);
  h.modal.onChooseItem(good);
  expect(h.openChat).toHaveBeenCalledWith('a');
});

test('Shift+Enter opens the selected chat file and closes', async () => {
  const h = await setup([summary('a', 1), summary('b', 5)]);
  press(h, 'Enter');
  expect(h.openFile).toHaveBeenCalledWith('fxidian-chats/b.md');
  expect(h.openChat).not.toHaveBeenCalled();
  expect(document.body.querySelector('.fxidian-history-modal')).toBeNull();
});

test('Shift+Backspace confirms, removes, then refreshes the list', async () => {
  const h = await setup([summary('a', 1), summary('b', 5)]);
  press(h, 'Backspace');
  await tick();
  expect(document.body.textContent).toContain('Delete chat Chat b? This removes the file.');
  h.list.mockResolvedValue([summary('a', 1)]);
  button('Delete').click();
  await tick();
  expect(h.remove).toHaveBeenCalledWith('b');
  expect(h.deleted).toHaveBeenCalledWith('b');
  expect(rows()).toHaveLength(1);
});

test('cancelling the confirm removes nothing', async () => {
  const h = await setup([summary('a', 1)]);
  press(h, 'Backspace');
  await tick();
  button('Cancel').click();
  await tick();
  expect(h.remove).not.toHaveBeenCalled();
  expect(h.deleted).not.toHaveBeenCalled();
  expect(rows()).toHaveLength(1);
});
