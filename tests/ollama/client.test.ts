import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OllamaClient } from '../../src/ollama/client';
import { OllamaResponseError, OllamaUnreachableError } from '../../src/ollama/errors';
import tags from './fixtures/tags.json';

const request = vi.fn();
const client = new OllamaClient(() => 'http://127.0.0.1:11434', request as never);

beforeEach(() => request.mockReset());

describe('OllamaClient.listModels', () => {
  it('parses the real tags payload without calling /api/show', async () => {
    request.mockResolvedValueOnce({ status: 200, json: tags });
    expect(await client.listModels()).toEqual([
      { name: 'granite4.1:3b', contextLength: 131072, supportsTools: true, supportsThinking: false },
      { name: 'qwen3:8b', contextLength: 40960, supportsTools: true, supportsThinking: true },
    ]);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('falls back to /api/show when capabilities are missing', async () => {
    request
      .mockResolvedValueOnce({ status: 200, json: { models: [{ name: 'old:1b' }] } })
      .mockResolvedValueOnce({
        json: { capabilities: ['completion'], model_info: { 'llama.context_length': 8192 } },
      });
    expect(await client.listModels()).toEqual([{ name: 'old:1b', contextLength: 8192, supportsTools: false, supportsThinking: false }]);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1]?.[0]).toMatchObject({
      url: 'http://127.0.0.1:11434/api/show',
      method: 'POST',
      body: JSON.stringify({ model: 'old:1b' }),
    });
  });

  it('ignores unknown fields', async () => {
    request.mockResolvedValueOnce({
      json: { extra: 1, models: [{ name: 'x', capabilities: ['completion'], zzz: true, details: { foo: 1 } }] },
    });
    expect(await client.listModels()).toEqual([{ name: 'x', contextLength: null, supportsTools: false, supportsThinking: false }]);
  });

  it('throws OllamaResponseError on invalid shape', async () => {
    request.mockResolvedValueOnce({ status: 200, json: { models: 'x' } });
    await expect(client.listModels()).rejects.toThrow(OllamaResponseError);
  });

  it('throws OllamaUnreachableError when the request fails', async () => {
    request.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(client.listModels()).rejects.toThrow(OllamaUnreachableError);
  });

  it('rejects a tags entry with wrong-typed capabilities', async () => {
    request.mockResolvedValueOnce({ status: 200, json: { models: [{ name: 'x', capabilities: 'tools' }] } });
    await expect(client.listModels()).rejects.toThrow(OllamaResponseError);
  });

  it('keeps a model with defaults when /api/show returns wrong types', async () => {
    request
      .mockResolvedValueOnce({ status: 200, json: { models: [{ name: 'bad:1b' }] } })
      .mockResolvedValueOnce({ status: 200, json: { capabilities: 'tools' } });
    expect(await client.listModels()).toEqual([{ name: 'bad:1b', contextLength: null, supportsTools: false, supportsThinking: false }]);
  });

  it('isolates a failing /api/show per model', async () => {
    request
      .mockResolvedValueOnce({ status: 200, json: { models: [{ name: 'a:1b' }, { name: 'b:1b' }] } })
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ status: 200, json: { capabilities: ['completion', 'tools'], model_info: { 'q.context_length': 4096 } } });
    expect(await client.listModels()).toEqual([
      { name: 'a:1b', contextLength: null, supportsTools: false, supportsThinking: false },
      { name: 'b:1b', contextLength: 4096, supportsTools: true, supportsThinking: false },
    ]);
  });

  it('keeps a model with defaults when /api/show returns HTTP 500', async () => {
    request
      .mockResolvedValueOnce({ status: 200, json: { models: [{ name: 'a:1b' }] } })
      .mockResolvedValueOnce({ status: 500, json: {} });
    expect(await client.listModels()).toEqual([{ name: 'a:1b', contextLength: null, supportsTools: false, supportsThinking: false }]);
  });

  it('throws OllamaResponseError with the status on non-2xx tags', async () => {
    request.mockResolvedValueOnce({ status: 503, json: {} });
    const err = await client.listModels().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OllamaResponseError);
    expect((err as Error).message).toContain('503');
  });

  it('passes throw: false to requestUrl', async () => {
    request.mockResolvedValueOnce({ status: 200, json: { models: [] } });
    await client.listModels();
    expect(request.mock.calls[0]?.[0]).toMatchObject({ throw: false });
  });
});

describe('OllamaClient.loadedContext', () => {
  const ps = (...models: object[]) => ({ status: 200, json: { models } });

  it('reads the context size of a running model without loading it', async () => {
    request.mockResolvedValueOnce(ps({ name: 'b', context_length: 1 }, { name: 'a', context_length: 4096 }));
    expect(await client.loadedContext('a')).toBe(4096);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('loads the model first when it is not running', async () => {
    request
      .mockResolvedValueOnce(ps())
      .mockResolvedValueOnce({ status: 200, json: { done: true } })
      .mockResolvedValueOnce(ps({ name: 'a', context_length: 4096 }));
    expect(await client.loadedContext('a')).toBe(4096);
    expect(request.mock.calls[1]?.[0]).toMatchObject({ url: 'http://127.0.0.1:11434/api/generate', method: 'POST' });
  });

  it('returns null when unknown or unreachable', async () => {
    request.mockResolvedValueOnce(ps({ name: 'a' }));
    expect(await client.loadedContext('a')).toBeNull();
    request.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    expect(await client.loadedContext('a')).toBeNull();
  });
});
