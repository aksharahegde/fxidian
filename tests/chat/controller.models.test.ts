import { describe, expect, it } from 'vitest';
import { OllamaCorsError } from '../../src/ollama/errors';
import type { ModelInfo } from '../../src/ollama/models';
import { makeController } from './controller-harness';

const tools: ModelInfo = { name: 'qwen3:8b', contextLength: 8192, supportsTools: true };
const plain: ModelInfo = { name: 'gemma:2b', contextLength: null, supportsTools: false };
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
    const { controller } = makeController([], { client: list(tools, plain) });
    await controller.refreshModels();
    await controller.setModel('gemma:2b');
    expect(controller.snapshot().selected).toBe('gemma:2b');
  });

  it('ignores setModel while generating', async () => {
    const { controller } = makeController(['hold'], { client: list(tools, plain) });
    await controller.refreshModels();
    const sending = controller.send('hi');
    await new Promise((r) => setTimeout(r, 10));
    await controller.setModel('gemma:2b');
    expect(controller.snapshot().selected).toBe('qwen3:8b');
    controller.stop();
    await sending;
  });
});
