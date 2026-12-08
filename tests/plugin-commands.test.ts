import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { App, Command, Plugin } from 'obsidian';
import { noticeLog } from './mocks/obsidian';

const hoisted = vi.hoisted(() => ({ onChoose: null as ((id: string) => void) | null }));
vi.mock('../src/plugin-view', () => ({
  activateView: () => Promise.resolve({}),
  chatViewOf: () => null,
}));
vi.mock('../src/history/history-modal', () => ({
  HistoryModal: class {
    constructor(_app: unknown, _store: unknown, onChoose: (id: string) => void) {
      hoisted.onChoose = onChoose;
    }
    open(): void {
      return undefined;
    }
  },
}));

const { registerCommands, openHistoryModal } = await import('../src/plugin-commands');
type Deps = Parameters<typeof registerCommands>[1];

const tick = (): Promise<void> => new Promise((r) => { setTimeout(r, 0); });

function setup(status: 'idle' | 'generating') {
  const newChat = vi.fn(() => Promise.resolve());
  const loadChat = vi.fn(() => Promise.resolve());
  const deps = {
    app: {} as unknown as App,
    controller: { newChat, loadChat, attachSelection: vi.fn(), chatId: 'x', snapshot: () => ({ status }) },
    store: {},
    data: { settings: {} },
  } as unknown as Deps;
  const commands = new Map<string, Command>();
  registerCommands({ addCommand: (c: Command) => commands.set(c.id, c) } as unknown as Plugin, deps);
  return { deps, commands, newChat, loadChat };
}

beforeEach(() => {
  noticeLog.length = 0;
  hoisted.onChoose = null;
});

describe('busy guards', () => {
  it('New chat shows a notice and does nothing while generating', async () => {
    const { commands, newChat } = setup('generating');
    commands.get('new-chat')?.callback?.();
    await tick();
    expect(noticeLog).toContain('Stop the current reply first.');
    expect(newChat).not.toHaveBeenCalled();
  });

  it('New chat runs when idle', async () => {
    const { commands, newChat } = setup('idle');
    commands.get('new-chat')?.callback?.();
    await tick();
    expect(newChat).toHaveBeenCalled();
    expect(noticeLog).toEqual([]);
  });

  it('choosing a chat in history shows a notice while generating', async () => {
    const { deps, loadChat } = setup('generating');
    openHistoryModal(deps);
    hoisted.onChoose?.('abc');
    await tick();
    expect(noticeLog).toContain('Stop the current reply first.');
    expect(loadChat).not.toHaveBeenCalled();
  });

  it('choosing a chat in history loads it when idle', async () => {
    const { deps, loadChat } = setup('idle');
    openHistoryModal(deps);
    hoisted.onChoose?.('abc');
    await tick();
    expect(loadChat).toHaveBeenCalledWith('abc');
  });
});
