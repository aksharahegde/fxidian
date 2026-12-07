import { describe, expect, it } from 'vitest';
import type { requestUrl } from 'obsidian';
import { probeOllama } from '../../src/ollama/probe';

type Request = typeof requestUrl;
const reply = (status: number, json: unknown): Request =>
  (() => Promise.resolve({ status, json })) as unknown as Request;

describe('probeOllama', () => {
  it('is true for a valid /api/tags response', async () => {
    expect(await probeOllama('http://h:1/', reply(200, { models: [] }))).toBe(true);
  });

  it('is false for HTTP errors, invalid bodies and thrown requests', async () => {
    expect(await probeOllama('http://h:1', reply(500, { models: [] }))).toBe(false);
    expect(await probeOllama('http://h:1', reply(200, { nope: 1 }))).toBe(false);
    const failing = (() => Promise.reject(new Error('net'))) as unknown as Request;
    expect(await probeOllama('http://h:1', failing)).toBe(false);
  });

  it('requests /api/tags without a double slash', async () => {
    let url = '';
    const spy = ((req: { url: string }) => {
      url = req.url;
      return Promise.resolve({ status: 200, json: { models: [] } });
    }) as unknown as Request;
    await probeOllama('http://h:1/', spy);
    expect(url).toBe('http://h:1/api/tags');
  });
});
