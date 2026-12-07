import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OllamaClient } from '../../src/ollama/client';
import { OllamaResponseError, OllamaUnreachableError } from '../../src/ollama/errors';
import tags from './fixtures/tags.json';

const request = vi.fn();
const client = new OllamaClient(() => 'http://127.0.0.1:11434', request as never);

beforeEach(() => request.mockReset());

describe('OllamaClient.listModels', () => {
  it('parses the real tags payload without calling /api/show', async () => {
    request.mockResolvedValueOnce({ json: tags });
    expect(await client.listModels()).toEqual([
      { name: 'granite4.1:3b', contextLength: 131072, supportsTools: true },
      { name: 'qwen3:8b', contextLength: 40960, supportsTools: true },
    ]);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('falls back to /api/show when capabilities are missing', async () => {
    request
      .mockResolvedValueOnce({ json: { models: [{ name: 'old:1b' }] } })
      .mockResolvedValueOnce({
        json: { capabilities: ['completion'], model_info: { 'llama.context_length': 8192 } },
      });
    expect(await client.listModels()).toEqual([{ name: 'old:1b', contextLength: 8192, supportsTools: false }]);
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
    expect(await client.listModels()).toEqual([{ name: 'x', contextLength: null, supportsTools: false }]);
  });

  it('throws OllamaResponseError on invalid shape', async () => {
    request.mockResolvedValueOnce({ json: { models: 'x' } });
    await expect(client.listModels()).rejects.toThrow(OllamaResponseError);
  });

  it('throws OllamaUnreachableError when the request fails', async () => {
    request.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(client.listModels()).rejects.toThrow(OllamaUnreachableError);
  });
});
