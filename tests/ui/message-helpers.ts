import { vi } from 'vitest';
import type { App } from 'obsidian';
import type { ToolPillState, UiMessage } from '../../src/chat/events';

export const openLinkText = vi.fn(() => Promise.resolve());
export const trigger = vi.fn();

export const fakeApp = (): App => ({ workspace: { openLinkText, trigger } }) as unknown as App;

export const assistant = (id = 'a1', over: Partial<UiMessage> = {}): UiMessage => ({
  id,
  role: 'assistant',
  createdAt: new Date(2026, 0, 1, 9, 5),
  model: 'qwen3',
  parts: [],
  ...over,
});

export const pillState = (callId: string, over: Partial<ToolPillState> = {}): ToolPillState => ({
  callId,
  name: 'read_note',
  status: 'running',
  ...over,
});
