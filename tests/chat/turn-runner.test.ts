import { describe, expect, it } from 'vitest';
import type { ToolOutcome } from '../../src/approval/channel';
import type { ChatViewEvent } from '../../src/chat/events';
import { ToolCallTracker } from '../../src/chat/tool-tracker';
import { runTurn } from '../../src/chat/turn-runner';
import { OllamaCorsError, OllamaUnreachableError } from '../../src/ollama/errors';
import { FakeBackend, type Step } from './fake-backend';

function run(script: Step[], outcomes = new Map<string, ToolOutcome>(), signal = new AbortController().signal, showReasoning?: boolean) {
  const emitted: ChatViewEvent[] = [];
  const result = runTurn({
    backend: new FakeBackend(script), text: 'hi', ctx: { activePath: null, includeNote: false }, signal,
    messageId: 'm', tracker: new ToolCallTracker(), outcomes, emit: (e) => emitted.push(e), showReasoning,
  });
  return { emitted, result };
}

describe('runTurn', () => {
  it('maps text, reasoning and tool events', async () => {
    const { emitted, result } = run([
      { type: 'reasoning', delta: 'think' },
      { type: 'tool_start', id: 's', name: 'search_notes', input: { query: 'cats' } },
      { type: 'tool_end', id: 's', name: 'search_notes', isError: false },
      { type: 'tool_start', id: 'r', name: 'read_note', input: { path: 'A.md' } },
      { type: 'tool_end', id: 'r', name: 'read_note', isError: true },
      { type: 'text', delta: 'ok' },
      { type: 'done', stopReason: 'stop' },
    ]);
    expect(await result).toBe('complete');
    const tools = emitted.flatMap((e) => (e.type === 'tool' ? [[e.tool.callId, e.tool.target, e.tool.status]] : []));
    expect(tools).toEqual([
      ['s', 'cats', 'running'], ['s', undefined, 'done'], ['r', 'A.md', 'running'], ['r', undefined, 'error'],
    ]);
    expect(emitted[0]).toEqual({ type: 'reasoning-delta', messageId: 'm', delta: 'think' });
  });

  it('drops reasoning when hidden and passes it when shown', async () => {
    const steps: Step[] = [{ type: 'reasoning', delta: 'think' }, { type: 'text', delta: 'ok' }];
    const kinds = async (show: boolean | undefined) => {
      const { emitted, result } = run(steps, new Map(), new AbortController().signal, show);
      await result;
      return emitted.map((e) => e.type);
    };
    expect(await kinds(false)).toEqual(['text-delta', 'turn-ended']);
    expect(await kinds(true)).toEqual(['reasoning-delta', 'text-delta', 'turn-ended']);
    expect(await kinds(undefined)).toEqual(['reasoning-delta', 'text-delta', 'turn-ended']);
  });

  it('maps recorded outcomes at tool_end, awaiting-approval being transient', async () => {
    const outcomes = new Map<string, ToolOutcome>([['a', 'applied'], ['f', 'failed'], ['w', 'awaiting-approval']]);
    const steps: Step[] = ['a', 'f', 'w'].flatMap((id): Step[] => [
      { type: 'tool_start', id, name: 'edit_note' },
      { type: 'tool_end', id, name: 'edit_note', isError: false },
    ]);
    const { emitted, result } = run(steps, outcomes);
    await result;
    const ends = emitted.flatMap((e) => (e.type === 'tool' && e.tool.status !== 'running' ? [e.tool.status] : []));
    expect(ends).toEqual(['applied', 'error', 'error']);
  });

  it('marks a write tool with no outcome as error and carries the short error text', async () => {
    const { emitted, result } = run([
      { type: 'tool_start', id: 'e', name: 'edit_note', input: { edits: [{ find: 'a', replace: 'b' }] } },
      { type: 'tool_end', id: 'e', name: 'edit_note', isError: false, content: '{"error":"No match for find text."}' },
      { type: 'tool_start', id: 'c', name: 'create_note' },
      { type: 'tool_end', id: 'c', name: 'create_note', isError: false },
    ]);
    await result;
    const tools = emitted.flatMap((e) => (e.type === 'tool' ? [e.tool] : []));
    expect(tools[0]).toMatchObject({ callId: 'e', status: 'running', detail: '1 edit' });
    expect(tools[1]).toEqual({ callId: 'e', name: 'edit_note', status: 'error', error: 'No match for find text.' });
    expect(tools[3]).toEqual({ callId: 'c', name: 'create_note', status: 'error' });
  });

  it('keeps the error text for a failed outcome and never shows raw JSON for writes', async () => {
    const outcomes = new Map<string, ToolOutcome>([['f', 'failed']]);
    const { emitted, result } = run([
      { type: 'tool_start', id: 'f', name: 'edit_note' },
      { type: 'tool_end', id: 'f', name: 'edit_note', isError: false, content: '{"weird":1}' },
    ], outcomes);
    await result;
    const last = emitted.flatMap((e) => (e.type === 'tool' ? [e.tool] : [])).at(-1);
    expect(last).toEqual({ callId: 'f', name: 'edit_note', status: 'error' });
  });

  it('marks still-running pills as stopped when the turn is aborted', async () => {
    const ac = new AbortController();
    const { emitted, result } = run([
      { type: 'tool_start', id: 'a', name: 'read_note', input: { path: 'A.md' } },
      { type: 'tool_start', id: 'b', name: 'search_notes', input: { query: 'q' } },
      { type: 'tool_end', id: 'b', name: 'search_notes', isError: false },
      () => { ac.abort(); },
      { type: 'text', delta: 'x' },
    ], new Map(), ac.signal);
    expect(await result).toBe('stopped');
    const tools = emitted.flatMap((e) => (e.type === 'tool' ? [e.tool] : []));
    expect(tools.at(-1)).toEqual({ callId: 'a', name: 'read_note', status: 'error', error: 'stopped' });
    expect(tools.filter((t) => t.callId === 'b').map((t) => t.status)).toEqual(['running', 'done']);
  });

  it('returns stopped on abort and error on a generic throw', async () => {
    const ac = new AbortController();
    ac.abort();
    expect(await run([{ type: 'text', delta: 'x' }], new Map(), ac.signal).result).toBe('stopped');
    const failed = run([{ throws: new Error('boom') }]);
    expect(await failed.result).toBe('error');
    expect(failed.emitted.at(-1)).toEqual({ type: 'turn-ended', messageId: 'm', outcome: 'error', error: 'boom' });
  });

  it('rethrows CORS and unreachable errors after ending the turn', async () => {
    for (const err of [new OllamaCorsError(), new OllamaUnreachableError()]) {
      const { emitted, result } = run([{ throws: err }]);
      await expect(result).rejects.toBe(err);
      expect(emitted.at(-1)).toMatchObject({ type: 'turn-ended', outcome: 'error' });
    }
  });
});
