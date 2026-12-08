import { describe, expect, it, vi } from 'vitest';
import { ToolCallTracker } from '../../src/chat/tool-tracker';
import type { StoredChat } from '../../src/history/types';
import type { ModelInfo } from '../../src/ollama/models';
import { makeController } from './controller-harness';

const done = { type: 'done', stopReason: 'stop' } as const;
const text = { type: 'text', delta: 'hello' } as const;
const info = (name: string): ModelInfo => ({ name, contextLength: 8192, supportsTools: true, supportsThinking: false });
const list = (...m: ModelInfo[]) => ({ listModels: () => Promise.resolve(m) });

const stored = (over: Partial<StoredChat> = {}): StoredChat => ({
  id: 'old', title: 'Old', model: 'qwen3:8b', created: new Date(1), updated: new Date(2), context: null,
  messages: [
    { role: 'user', time: new Date(1), text: 'q', tools: [] },
    { role: 'assistant', time: new Date(2), model: 'qwen3:8b', text: 'a', tools: [] },
  ],
  extra: { frontmatter: { tags: ['k'] }, preamble: 'pre' },
  ...over,
});

describe('ChatController sessions', () => {
  it('chatId exposes the current session id and changes on newChat', async () => {
    const { controller } = makeController([]);
    const first = controller.chatId;
    await controller.newChat();
    expect(controller.chatId).not.toBe(first);
  });

  it('resume renders messages without reset; first send seeds once with the chat id', async () => {
    const { controller, backend, store, seen } = makeController([text, done], { lastChatId: 'old' });
    store.chats.set('old', stored());
    await controller.resumeLast();
    expect(seen.find((e) => e.type === 'chat-loaded')).toMatchObject({ messages: [{ role: 'user' }, { role: 'assistant' }] });
    expect(backend.resets).toEqual([]);
    await controller.send('one');
    await controller.send('two');
    expect(backend.resets).toEqual([{ seed: store.seed, sessionId: 'old' }]);
    expect(store.saves.at(-1)?.extra).toEqual({ frontmatter: { tags: ['k'] }, preamble: 'pre' });
  });

  it('resume of a missing chat yields an empty chat and clears lastChatId', async () => {
    const { controller, lastIds, seen } = makeController([], { lastChatId: 'gone' });
    await controller.resumeLast();
    expect(lastIds).toEqual([null]);
    expect(seen.find((e) => e.type === 'chat-loaded')).toMatchObject({ messages: [] });
  });

  it('resume with Ollama unreachable still renders the chat and does not seed', async () => {
    const client = { listModels: () => Promise.reject(new TypeError('Failed to fetch')) };
    const { controller, backend, store, seen } = makeController([], { lastChatId: 'old', client });
    store.chats.set('old', stored());
    await controller.refreshModels();
    await controller.resumeLast();
    expect(seen.some((e) => e.type === 'chat-loaded')).toBe(true);
    expect(controller.snapshot()).toMatchObject({ status: 'disabled', banner: { message: expect.stringContaining("Can't reach Ollama") as string } });
    expect(store.seeds).toEqual([]);
    expect(backend.resets).toEqual([]);
  });

  it('saves complete and stopped turns, never error turns, and registers lastChatId once', async () => {
    const { controller, backend, store, lastIds } = makeController([{ throws: new Error('boom') }]);
    await controller.send('first');
    expect(store.saves).toEqual([]);
    backend.script = [text, done];
    await controller.send('second');
    expect(store.saves).toHaveLength(1);
    expect(store.saves[0]?.messages.map((m) => m.text)).toEqual(['second', 'hello']);
    expect(store.checkpoints).toHaveLength(1);
    backend.script = [text, 'hold'];
    const sending = controller.send('third');
    await new Promise((r) => setTimeout(r, 0));
    controller.stop();
    await sending;
    expect(store.saves).toHaveLength(2);
    expect(store.saves[1]?.messages.at(-1)?.text).toBe('hello');
    expect(lastIds).toEqual(['id1']);
  });

  it('skips save and checkpoint when autosave is off', async () => {
    const { controller, store } = makeController([text, done], { settings: { autosave: false } });
    await controller.send('hi');
    expect(store.saves).toEqual([]);
    expect(store.checkpoints).toEqual([]);
  });

  it('notifies when save rejects', async () => {
    const { controller, store, notices } = makeController([text, done]);
    store.saveError = new Error('disk full');
    await controller.send('hi');
    expect(notices).toEqual(["Couldn't save chat: disk full"]);
  });

  it('retry resets from the last-good checkpoint and leaves one exchange', async () => {
    const { controller, backend, store } = makeController([text, done]);
    await controller.send('good');
    const good = store.checkpoints[0]?.bytes;
    backend.script = [{ throws: new Error('boom') }];
    await controller.send('bad');
    backend.script = [text, done];
    await controller.retry();
    expect(backend.resets.at(-1)).toMatchObject({ sessionId: 'id1', seed: { kind: 'checkpoint', bytes: good } });
    expect(backend.sends.map((s) => s.text)).toEqual(['good', 'bad', 'bad']);
    const roles = controller.snapshot().messages.map((m) => m.role);
    expect(roles).toEqual(['user', 'assistant', 'user', 'assistant']);
  });

  it('newChat uses a new id for reset and defers lastChatId to the first save', async () => {
    const { controller, backend, lastIds } = makeController([text, done]);
    await controller.newChat();
    expect(backend.resets).toEqual([{ seed: undefined, sessionId: 'id2' }]);
    expect(lastIds).toEqual([]);
    await controller.send('hi');
    expect(lastIds).toEqual(['id2']);
  });

  it('loadChat keeps the current model and hints when the chat model is missing', async () => {
    const { controller, store, seen } = makeController([], { client: list(info('llama3.1:8b')), settings: { defaultModel: 'llama3.1:8b' } });
    store.chats.set('old', stored());
    await controller.refreshModels();
    await controller.loadChat('old');
    expect(controller.snapshot().selected).toBe('llama3.1:8b');
    expect(seen.filter((e) => e.type === 'model-hint').at(-1)).toEqual({ type: 'model-hint', text: 'qwen3:8b not installed, using llama3.1:8b.' });
  });

  it('loadChat switches to an installed chat model', async () => {
    const { controller, backend, store } = makeController([], { client: list(info('llama3.1:8b'), info('qwen3:8b')), settings: { defaultModel: 'llama3.1:8b' } });
    store.chats.set('old', stored());
    await controller.refreshModels();
    await controller.loadChat('old');
    expect(controller.snapshot().selected).toBe('qwen3:8b');
    expect(backend.setModels).toContain('qwen3:8b');
  });

  it('ignores newChat, loadChat, and retry while generating', async () => {
    const { controller, backend, store, seen, lastIds } = makeController([{ throws: new Error('boom') }]);
    store.chats.set('old', stored());
    await controller.send('bad');
    backend.script = ['hold'];
    const sending = controller.send('again');
    const retrying = controller.retry();
    await retrying;
    const loadedBefore = seen.filter((e) => e.type === 'chat-loaded').length;
    await controller.newChat();
    await controller.loadChat('old');
    expect(backend.resets).toEqual([]);
    expect(backend.sends.map((x) => x.text)).toEqual(['bad', 'again']);
    expect(store.loads).toEqual([]);
    expect(lastIds).toEqual([]);
    expect(seen.filter((e) => e.type === 'chat-loaded')).toHaveLength(loadedBefore);
    controller.stop();
    await sending;
  });

  it('retry falls back to the transcript seed when autosave is off after a good turn', async () => {
    const { controller, backend, cfg } = makeController([text, done]);
    await controller.send('good');
    cfg.autosave = false;
    await controller.send('unsaved');
    backend.script = [{ throws: new Error('boom') }];
    await controller.send('bad');
    await controller.retry();
    expect(backend.resets.at(-1)?.seed).toMatchObject({ kind: 'transcript' });
  });

  it('retry without any good checkpoint uses a transcript seed', async () => {
    const { controller, backend } = makeController([{ throws: new Error('boom') }]);
    await controller.send('bad');
    await controller.retry();
    expect(backend.resets.at(-1)).toMatchObject({ sessionId: 'id1', seed: { kind: 'transcript', messages: [] } });
  });

  it('retry checkpoint seed carries the transcript fallback', async () => {
    const { controller, backend } = makeController([text, done]);
    await controller.send('good');
    backend.script = [{ throws: new Error('boom') }];
    await controller.send('bad');
    await controller.retry();
    const seed = backend.resets.at(-1)?.seed;
    expect(seed?.kind).toBe('checkpoint');
    if (seed?.kind === 'checkpoint') expect(seed.fallback.map((m) => m.text)).toEqual(['good', 'hello']);
  });

  it('a checkpoint failure after a good save is not reported as a save failure and clears lastGood', async () => {
    const { controller, backend, store, notices } = makeController([text, done]);
    await controller.send('good');
    backend.checkpointError = new Error('wasm');
    await controller.send('second');
    expect(store.saves).toHaveLength(2);
    expect(notices).toEqual([]);
    backend.script = [{ throws: new Error('boom') }];
    await controller.send('bad');
    await controller.retry();
    expect(backend.resets.at(-1)?.seed).toMatchObject({ kind: 'transcript' });
  });

  it('a failed seed restore notifies, aborts the send, and allows a later send', async () => {
    const { controller, backend, store, notices } = makeController([text, done], { lastChatId: 'old' });
    store.chats.set('old', stored());
    store.seedError = new Error('bad sidecar');
    await controller.resumeLast();
    await controller.send('hi');
    expect(notices).toEqual(["Couldn't restore chat: bad sidecar"]);
    expect(backend.sends).toEqual([]);
    store.seedError = null;
    await controller.send('hi again');
    expect(backend.sends.map((x) => x.text)).toEqual(['hi again']);
  });

  it('newChat clears messages and resets approver session and tool tracker', async () => {
    const resetTracker = vi.spyOn(ToolCallTracker.prototype, 'reset');
    const { controller, approver } = makeController([text, done]);
    const resetApprover = vi.spyOn(approver, 'resetSession');
    await controller.send('hi');
    resetTracker.mockClear();
    await controller.newChat();
    expect(controller.snapshot().messages).toEqual([]);
    expect(resetApprover).toHaveBeenCalledTimes(1);
    expect(resetTracker).toHaveBeenCalledTimes(1);
    resetTracker.mockRestore();
  });

  it('newChat does not touch the include-note flag when the reset fails', async () => {
    const { controller, backend, notices } = makeController([]);
    controller.setIncludeNote(false);
    backend.resetError = new Error('nope');
    await controller.newChat();
    expect(controller.snapshot().context.include).toBe(false);
    expect(notices).toEqual(["Couldn't start new chat: nope"]);
  });

  it('keeps the fallback hint after loading an installed model, since a load is not a manual pick', async () => {
    const { controller, store } = makeController([], { client: list(info('qwen3:8b')), settings: { defaultModel: 'gone:1b' } });
    store.chats.set('old', stored());
    await controller.refreshModels();
    await controller.loadChat('old');
    await controller.refreshModels();
    expect(controller.snapshot().modelHint).toBe('gone:1b not installed, using qwen3:8b.');
  });

  it('loadChat does not show a missing-model hint when no models are known', async () => {
    const { controller, store, seen } = makeController([]);
    store.chats.set('old', stored());
    await controller.loadChat('old');
    expect(seen.filter((e) => e.type === 'model-hint')).toEqual([]);
  });
});
