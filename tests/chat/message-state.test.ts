import { describe, expect, it } from 'vitest';
import { MessageState } from '../../src/chat/message-state';
import type { UiMessage } from '../../src/chat/events';

const msg: UiMessage = { id: 'm', role: 'assistant', createdAt: new Date(0), parts: [] };

describe('MessageState parts', () => {
  it('keeps reasoning, tool, reasoning, text in stream order', () => {
    const s = new MessageState();
    s.apply({ type: 'message-added', message: { ...msg, parts: [] } });
    s.apply({ type: 'reasoning-delta', messageId: 'm', delta: 'a' });
    s.apply({ type: 'reasoning-delta', messageId: 'm', delta: 'b' });
    s.apply({ type: 'tool', messageId: 'm', tool: { callId: 'c', name: 'read_note', status: 'running' } });
    s.apply({ type: 'reasoning-delta', messageId: 'm', delta: 'c' });
    s.apply({ type: 'text-delta', messageId: 'm', delta: 'x' });
    s.apply({ type: 'text-delta', messageId: 'm', delta: 'y' });
    expect(s.find('m')?.parts).toEqual([
      { kind: 'reasoning', text: 'ab' },
      { kind: 'tool', tool: { callId: 'c', name: 'read_note', status: 'running' } },
      { kind: 'reasoning', text: 'c' },
      { kind: 'text', text: 'xy' },
    ]);
  });
});
