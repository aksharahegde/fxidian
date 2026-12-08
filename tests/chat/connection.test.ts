import { describe, expect, it } from 'vitest';
import { checkConnection } from '../../src/chat/connection';
import { OllamaCorsError, OllamaUnreachableError } from '../../src/ollama/errors';

const url = 'http://127.0.0.1:11434';
const model = { name: 'qwen3:8b', contextLength: 8192, supportsTools: true, supportsThinking: false };
const ok = () => Promise.resolve();

describe('checkConnection', () => {
  it('returns models when reachable', async () => {
    expect(await checkConnection({ listModels: () => Promise.resolve([model]) }, ok, url)).toEqual({ ok: true, models: [model] });
  });

  it('shows the unreachable banner when listModels fails, without probing', async () => {
    let probed = false;
    const res = await checkConnection(
      { listModels: () => Promise.reject(new OllamaUnreachableError()) },
      () => { probed = true; return Promise.resolve(); },
      url,
    );
    expect(res).toEqual({
      ok: false,
      banner: { kind: 'error', message: "Can't reach Ollama at http://127.0.0.1:11434.", actions: ['retry', 'open-settings'] },
    });
    expect(probed).toBe(false);
  });

  it('shows the CORS banner when listModels succeeds but the probe hits CORS', async () => {
    const res = await checkConnection({ listModels: () => Promise.resolve([model]) }, () => Promise.reject(new OllamaCorsError()), url);
    expect(res).toEqual({
      ok: false,
      banner: {
        kind: 'error',
        message: 'Ollama blocked the request (CORS).',
        code: 'OLLAMA_ORIGINS=app://obsidian.md',
        hint: 'Restart Ollama after setting it.',
        actions: ['retry'],
      },
    });
  });

  it('shows the unreachable banner when the probe fails with a non-CORS error', async () => {
    const res = await checkConnection({ listModels: () => Promise.resolve([model]) }, () => Promise.reject(new OllamaUnreachableError()), url);
    expect(res).toMatchObject({ ok: false, banner: { message: "Can't reach Ollama at http://127.0.0.1:11434." } });
  });

  it('shows the no-models warning for an empty list', async () => {
    expect(await checkConnection({ listModels: () => Promise.resolve([]) }, ok, url)).toEqual({
      ok: false,
      banner: { kind: 'warning', message: 'No chat models found. Run ollama pull qwen3:8b.', code: 'ollama pull qwen3:8b', actions: ['retry'] },
    });
  });
});
