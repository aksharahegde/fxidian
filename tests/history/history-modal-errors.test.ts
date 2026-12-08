import { beforeEach, expect, test, vi } from 'vitest';
import { noticeLog } from '../mocks/obsidian';
import { HistoryModal } from '../../src/history/history-modal';
import { confirmDelete } from '../../src/history/confirm-modal';
import type { ChatStore } from '../../src/history/types';
import { app, button, press, setup, summary, tick } from './modal-helpers';

beforeEach(() => {
  document.body.empty();
  noticeLog.length = 0;
});

test('remove failure shows a Notice', async () => {
  const h = await setup([summary('a', 1)]);
  h.remove.mockRejectedValue(new Error('denied'));
  press(h, 'Backspace');
  await tick();
  button('Delete').click();
  await tick();
  expect(noticeLog).toContain("Couldn't delete chat: denied");
  expect(h.deleted).not.toHaveBeenCalled();
});

test('list failure shows a Notice and an empty list', async () => {
  const store = { list: vi.fn().mockRejectedValue(new Error('boom')), remove: vi.fn() } as unknown as ChatStore;
  const modal = new HistoryModal(app, store, vi.fn(), vi.fn());
  modal.open();
  await tick();
  expect(noticeLog).toContain("Couldn't load chats: boom");
  expect(modal.getItems()).toEqual([]);
});

test('shift shortcuts are no-ops when chooser shape is missing', async () => {
  const h = await setup([summary('a', 1)]);
  Reflect.set(h.modal, 'chooser', undefined);
  press(h, 'Enter');
  press(h, 'Backspace');
  await tick();
  expect(h.openFile).not.toHaveBeenCalled();
  expect(h.remove).not.toHaveBeenCalled();
});

test('confirm resolves true on Delete and false on Cancel', async () => {
  const yes = confirmDelete(app, 'T');
  button('Delete').click();
  expect(await yes).toBe(true);
  const no = confirmDelete(app, 'T');
  button('Cancel').click();
  expect(await no).toBe(false);
});
