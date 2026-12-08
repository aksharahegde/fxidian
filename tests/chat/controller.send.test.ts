import { describe, expect, it } from 'vitest';
import type { UiPart } from '../../src/chat/events';
import { makeController } from './controller-harness';

const done = { type: 'done', stopReason: 'stop' } as const;
const tools = (parts: UiPart[]) => parts.flatMap((p) => (p.kind === 'tool' ? [p.tool] : []));

describe('ChatController send', () => {
  it('emits the turn in order', async () => {
    const { controller, seen } = makeController([{ type: 'text', delta: 'Hel' }, { type: 'text', delta: 'lo' }, done]);
    controller.attachSelection({ notePath: 'A.md', text: 'sel' });
    await controller.send('hi');
    const kinds = seen.map((e) => (e.type === 'status' ? `status ${e.status}` : e.type === 'message-added' ? `added ${e.message.role}` : e.type));
    expect(kinds).toEqual([
      'selection', 'status generating', 'added user', 'selection', 'added assistant',
      'text-delta', 'text-delta', 'turn-ended', 'status idle', 'announce',
    ]);
    const added = seen.filter((e) => e.type === 'message-added');
    expect(added[0]?.message.selection).toEqual({ notePath: 'A.md', text: 'sel' });
    expect(added[1]?.message.model).toBe('qwen3:8b');
    expect(seen.find((e) => e.type === 'turn-ended')).toMatchObject({ outcome: 'complete' });
    expect(seen.at(-1)).toEqual({ type: 'announce', text: 'Assistant replied' });
    expect(seen.filter((e) => e.type === 'selection').at(-1)).toEqual({ type: 'selection', selection: null });
    expect(controller.snapshot().messages[1]?.parts).toEqual([{ kind: 'text', text: 'Hello' }]);
  });

  it('uses the active path captured at send time', async () => {
    const { controller, backend } = makeController([]);
    controller.setActiveNote('A.md');
    backend.script = [() => { controller.setActiveNote('B.md'); }, done];
    await controller.send('hi');
    expect(backend.sends[0]?.ctx.activePath).toBe('A.md');
  });

  it('keeps partial text when stopped', async () => {
    const { controller, seen } = makeController([{ type: 'text', delta: 'part' }, 'hold']);
    const sending = controller.send('hi');
    await new Promise((r) => setTimeout(r, 10));
    controller.stop();
    await sending;
    expect(seen.find((e) => e.type === 'turn-ended')).toMatchObject({ outcome: 'stopped' });
    expect(seen.at(-1)).toEqual({ type: 'announce', text: 'Stopped' });
    expect(controller.snapshot().messages[1]?.parts).toEqual([{ kind: 'text', text: 'part' }]);
  });

  it('keeps parallel tool calls distinct and maps outcomes by call id', async () => {
    const { controller, backend, channel, seen } = makeController([]);
    const start = (id: string) => ({ type: 'tool_start', id, name: 'edit_note', input: { path: `${id}.md` } }) as const;
    const end = (id: string) => ({ type: 'tool_end', id, name: 'edit_note', isError: false }) as const;
    const report = (outcome: 'rejected' | 'awaiting-approval') => () => { channel.report({ callId: 'b', name: 'edit_note', outcome }); };
    backend.script = [start('a'), start('b'), report('awaiting-approval'), report('rejected'), end('a'), end('b'), done];
    await controller.send('edit');
    const pills = tools(controller.snapshot().messages[1]?.parts ?? []);
    expect(pills.map((p) => [p.callId, p.target, p.status])).toEqual([
      ['a', 'a.md', 'error'],
      ['b', 'b.md', 'rejected'],
    ]);
    expect(seen.some((e) => e.type === 'tool' && e.tool.callId === 'b' && e.tool.status === 'awaiting-approval')).toBe(true);
  });

  it('starts one turn for concurrent sends and ignores blank input', async () => {
    const { controller, backend } = makeController([{ type: 'text', delta: 'x' }, done]);
    await controller.send('   ');
    expect(backend.sends).toHaveLength(0);
    await Promise.all([controller.send('one'), controller.send('two')]);
    expect(backend.sends.map((s) => s.text)).toEqual(['one']);
  });
});
