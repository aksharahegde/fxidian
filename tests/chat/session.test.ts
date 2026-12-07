import { describe, expect, it } from 'vitest';
import type { UiMessage } from '../../src/chat/events';
import { fromStored, toStored } from '../../src/chat/session';

const meta = { id: 'c1', title: 't', model: 'm', created: new Date(1), updated: new Date(2), context: null };
const at = new Date(5);

const messages: UiMessage[] = [
  { id: 'a', role: 'user', createdAt: at, parts: [{ kind: 'text', text: 'hi' }], selection: { notePath: 'n.md', text: 'sel' } },
  {
    id: 'b', role: 'assistant', createdAt: at, model: 'qwen3:8b', outcome: 'complete',
    parts: [
      { kind: 'tool', tool: { callId: 't1', name: 'edit_note', target: 'n.md', status: 'applied' } },
      { kind: 'tool', tool: { callId: 't2', name: 'read_note', status: 'error' } },
      { kind: 'text', text: 'done' },
    ],
  },
];

describe('session mappers', () => {
  it('round-trips text, model, tool outcomes, and selection', () => {
    const back = fromStored(toStored(messages, meta));
    expect(back.map((m) => ({ role: m.role, model: m.model, selection: m.selection }))).toEqual([
      { role: 'user', model: undefined, selection: { notePath: 'n.md', text: 'sel' } },
      { role: 'assistant', model: 'qwen3:8b', selection: undefined },
    ]);
    expect(back[0]?.parts).toEqual([{ kind: 'text', text: 'hi' }]);
    expect(back[1]?.parts).toEqual([
      { kind: 'tool', tool: { callId: 't1', name: 'edit_note', target: 'n.md', status: 'applied' } },
      { kind: 'tool', tool: { callId: 't2', name: 'read_note', status: 'error' } },
      { kind: 'text', text: 'done' },
    ]);
  });

  it('drops an errored exchange and keeps extra', () => {
    const failed: UiMessage[] = [
      ...messages,
      { id: 'c', role: 'user', createdAt: at, parts: [{ kind: 'text', text: 'again' }] },
      { id: 'd', role: 'assistant', createdAt: at, parts: [], outcome: 'error' },
    ];
    const extra = { frontmatter: { tags: ['x'] }, preamble: 'p' };
    const stored = toStored(failed, { ...meta, extra });
    expect(stored.messages.map((m) => m.text)).toEqual(['hi', 'done']);
    expect(stored.extra).toBe(extra);
  });
});
