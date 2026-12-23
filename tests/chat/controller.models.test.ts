import { describe, expect, it, vi } from 'vitest';
import { OllamaCorsError } from '../../src/ollama/errors';
import type { ModelInfo } from '../../src/ollama/models';
import { makeController } from './controller-harness';

const tools: ModelInfo = { name: 'qwen3:8b', contextLength: 8192, supportsTools: true, supportsThinking: false };
const plain: ModelInfo = { name: 'gemma:2b', contextLength: null, supportsTools: false, supportsThinking: false };
const done = { type: 'done', stopReason: 'stop' } as const;
const list = (...m: ModelInfo[]) => ({ listModels: () => Promise.resolve(m) });

describe('ChatController models', () => {
  it('loads models, clears the banner, and goes idle', async () => {
    const { controller, seen } = makeController([], { client: list(tools, plain) });
    await controller.refreshModels();
    const snap = controller.snapshot();
    expect(snap).toMatchObject({ status: 'idle', banner: null, selected: 'qwen3:8b', modelHint: null });
    expect(snap.models.map((m) => m.label)).toEqual(['qwen3:8b', 'gemma:2b (no tools)']);
    expect(seen.some((e) => e.type === 'models')).toBe(true);
    expect(controller.modelInfo('gemma:2b')).toEqual(plain);
  });

  it('disables and shows the CORS banner when the probe fails, then Retry clears it after success', async () => {
    let fail = true;
    const { controller } = makeController([], {
      client: list(tools),
      probeStreaming: () => (fail ? Promise.reject(new OllamaCorsError()) : Promise.resolve()),
    });
    await controller.refreshModels();
    expect(controller.snapshot()).toMatchObject({ status: 'disabled', banner: { message: 'Ollama blocked the request (CORS).' } });
    await controller.refreshModels();
    expect(controller.snapshot().banner).not.toBeNull();
    fail = false;
    await controller.refreshModels();
    expect(controller.snapshot()).toMatchObject({ status: 'idle', banner: null });
  });

  it('shows the CORS banner when send fails with a CORS error, and clears it after a good send', async () => {
    const { controller, backend } = makeController([{ throws: new OllamaCorsError() }]);
    await controller.send('hi');
    expect(controller.snapshot().banner?.message).toBe('Ollama blocked the request (CORS).');
    backend.script = [done];
    await controller.send('again');
    expect(controller.snapshot().banner).toBeNull();
  });

  it('emits the no-tools hint for a model without tools', async () => {
    const { controller, seen } = makeController([], { client: list(tools, plain) });
    await controller.refreshModels();
    await controller.setModel('gemma:2b');
    expect(seen.filter((e) => e.type === 'model-hint').at(-1)).toEqual({
      type: 'model-hint',
      text: "This model can't use tools: no note edits or search.",
    });
    expect(controller.snapshot().selected).toBe('gemma:2b');
  });

  it('reports a missing default model and falls back', async () => {
    const { controller } = makeController([], { client: list(plain), settings: { defaultModel: 'llama3:8b' } });
    await controller.refreshModels();
    expect(controller.snapshot().selected).toBe('gemma:2b');
    expect(controller.snapshot().modelHint).toBe('llama3:8b not installed, using gemma:2b.');
  });

  it('never writes the default model setting on setModel', async () => {
    const { controller, cfg } = makeController([], { client: list(tools, plain) });
    await controller.refreshModels();
    await controller.setModel('gemma:2b');
    expect(controller.snapshot().selected).toBe('gemma:2b');
    expect(cfg.defaultModel).toBe('qwen3:8b');
  });

  it('ignores setModel while generating', async () => {
    const { controller, backend } = makeController(['hold'], { client: list(tools, plain) });
    await controller.refreshModels();
    const sending = controller.send('hi');
    await controller.setModel('gemma:2b');
    expect(controller.snapshot().selected).toBe('qwen3:8b');
    expect(backend.setModels).toEqual([]);
    controller.stop();
    await sending;
  });

  it('resyncs the backend to the default when the picked model disappears', async () => {
    let installed = [tools, plain];
    const { controller, backend } = makeController([], { client: { listModels: () => Promise.resolve(installed) } });
    await controller.refreshModels();
    await controller.setModel('gemma:2b');
    installed = [tools];
    await controller.refreshModels();
    expect(controller.snapshot().selected).toBe('qwen3:8b');
    expect(backend.setModels).toEqual(['gemma:2b', 'qwen3:8b']);
  });

  it('reverts the selection and shows a banner when setModel throws', async () => {
    const { controller, backend } = makeController([], { client: list(tools, plain) });
    await controller.refreshModels();
    backend.setModelError = new Error('boom');
    await expect(controller.setModel('gemma:2b')).resolves.toBeUndefined();
    expect(controller.snapshot().selected).toBe('qwen3:8b');
    expect(controller.snapshot().banner).toEqual({ kind: 'error', message: "Couldn't switch model: boom", actions: ['retry'] });
  });

  it('keeps status idle and shows a banner when refresh cannot sync the backend', async () => {
    const { controller, backend } = makeController([], { client: list(plain), settings: { defaultModel: 'llama3:8b' } });
    backend.setModelError = new Error('nope');
    await expect(controller.refreshModels()).resolves.toBeUndefined();
    expect(controller.snapshot()).toMatchObject({ status: 'idle', banner: { message: "Couldn't switch model: nope" } });
  });

  it('keeps the missing-model hint across refreshes while the default is missing', async () => {
    const { controller } = makeController([], { client: list(plain), settings: { defaultModel: 'llama3:8b' } });
    await controller.refreshModels();
    await controller.refreshModels();
    expect(controller.snapshot().modelHint).toBe('llama3:8b not installed, using gemma:2b.');
  });

  it('preloads the selected model, and does nothing before one is selected', async () => {
    const loadedContext = vi.fn<(id: string) => Promise<number | null>>(() => Promise.resolve(4096));
    const { controller } = makeController([], { client: { ...list(tools), loadedContext } });
    controller.preload();
    expect(loadedContext).not.toHaveBeenCalled();
    await controller.refreshModels();
    controller.preload();
    expect(loadedContext.mock.calls).toEqual([['qwen3:8b']]);
  });
});
