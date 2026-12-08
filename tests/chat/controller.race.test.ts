import { describe, expect, it } from 'vitest';
import type { StoredChat } from '../../src/history/types';
import { OllamaCorsError, OllamaUnreachableError } from '../../src/ollama/errors';
import type { ModelInfo } from '../../src/ollama/models';
import { makeController } from './controller-harness';

const done = { type: 'done', stopReason: 'stop' } as const;
const info = (name: string): ModelInfo => ({ name, contextLength: 8192, supportsTools: true, supportsThinking: false });
const list = (...m: ModelInfo[]) => ({ listModels: () => Promise.resolve(m) });
const stored = (over: Partial<StoredChat> = {}): StoredChat => ({
  id: 'old', title: 'Old', model: 'qwen3:8b', created: new Date(1), updated: new Date(2), context: null,
  messages: [
    { role: 'user', time: new Date(1), text: 'q', tools: [] },
    { role: 'assistant', time: new Date(2), model: 'qwen3:8b', text: 'a', tools: [] },
  ],
  ...over,
});
const tick = (): Promise<void> => new Promise((r) => { setTimeout(r, 0); });

function gated(store: { load: (id: string) => Promise<StoredChat> }, chat: StoredChat) {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => { release = r; });
  store.load = async () => {
    await gate;
    return chat;
  };
  return release;
}

describe('session load races', () => {
  it('refuses a send while a chat load is in flight', async () => {
    const { controller, backend, store } = makeController([done]);
    const release = gated(store, stored());
    const loading = controller.loadChat('old');
    await controller.send('hi');
    release();
    await loading;
    expect(backend.sends).toEqual([]);
    expect(controller.chatId).toBe('old');
    expect(controller.snapshot().messages).toHaveLength(2);
  });

  it('bails out of resume when a turn started during the load', async () => {
    const { controller, store, lastIds } = makeController(['hold'], { lastChatId: 'old' });
    const release = gated(store, stored());
    const sending = controller.send('mine');
    await tick();
    const resuming = controller.resumeLast();
    release();
    await resuming;
    controller.stop();
    await sending;
    expect(controller.chatId).not.toBe('old');
    expect(controller.snapshot().messages[0]).toMatchObject({ role: 'user', parts: [{ kind: 'text', text: 'mine' }] });
    expect(store.checkpoints.map((c) => c.id)).not.toContain('old');
    expect(lastIds).not.toContain('old');
  });

  it('bails out of loadChat when a turn started during the load', async () => {
    const { controller, store } = makeController(['hold']);
    const release = gated(store, stored());
    const sending = controller.send('mine');
    await tick();
    const loading = controller.loadChat('old');
    release();
    await loading;
    controller.stop();
    await sending;
    expect(controller.chatId).not.toBe('old');
  });
});

describe('resume model and connection status', () => {
  it('restores the saved chat model on resume', async () => {
    const { controller, backend, store } = makeController([], { lastChatId: 'old', client: list(info('qwen3:8b'), info('gemma:2b')) });
    store.chats.set('old', stored({ model: 'gemma:2b' }));
    await controller.refreshModels();
    await controller.resumeLast();
    expect(controller.snapshot().selected).toBe('gemma:2b');
    expect(backend.setModels).toContain('gemma:2b');
  });

  it('uses the banner message as the disabled reason when Ollama is down at startup', async () => {
    const client = { listModels: () => Promise.reject(new TypeError('Failed to fetch')) };
    const { controller } = makeController([], { client });
    await controller.refreshModels();
    const snap = controller.snapshot();
    expect(snap.status).toBe('disabled');
    expect(snap.reason).toBe(snap.banner?.message);
  });

  it.each([new OllamaUnreachableError(), new OllamaCorsError()])('disables the composer with a reason when %s ends a turn', async (err) => {
    const { controller } = makeController([{ throws: err }]);
    await controller.send('hi');
    const snap = controller.snapshot();
    expect(snap.status).toBe('disabled');
    expect(snap.reason).toBe(snap.banner?.message);
  });
});
