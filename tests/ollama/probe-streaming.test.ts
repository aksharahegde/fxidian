import { describe, expect, it } from 'vitest';
import { OllamaCorsError, OllamaUnreachableError } from '../../src/ollama/errors';
import { OllamaClient } from '../../src/ollama/client';

const make = (f: () => Promise<Response>) => new OllamaClient(() => 'http://127.0.0.1:11434/', (() => { throw new Error('unused'); }), f);

describe('probeStreamingFetch', () => {
  it('resolves on 2xx', async () => {
    await expect(make(() => Promise.resolve(new Response('{}'))).probeStreamingFetch()).resolves.toBeUndefined();
  });

  it('maps TypeError to OllamaCorsError', async () => {
    await expect(make(() => Promise.reject(new TypeError('Failed to fetch'))).probeStreamingFetch()).rejects.toBeInstanceOf(OllamaCorsError);
  });

  it('maps non-2xx to OllamaUnreachableError', async () => {
    await expect(make(() => Promise.resolve(new Response('', { status: 500 }))).probeStreamingFetch()).rejects.toBeInstanceOf(OllamaUnreachableError);
  });
});
