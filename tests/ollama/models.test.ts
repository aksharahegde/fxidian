import { describe, expect, it } from 'vitest';
import { contextFromModelInfo, isChatModel, toModelInfo } from '../../src/ollama/models';

describe('models helpers', () => {
  it('filters embedding and non-completion models', () => {
    expect(isChatModel(['completion', 'tools'])).toBe(true);
    expect(isChatModel(['embedding'])).toBe(false);
    expect(isChatModel(['tools'])).toBe(false);
    expect(isChatModel(['completion', 'embedding'])).toBe(false);
  });

  it('reads any *.context_length key', () => {
    expect(contextFromModelInfo({ 'llama.context_length': 8192 })).toBe(8192);
    expect(contextFromModelInfo({ other: 1 })).toBeNull();
    expect(contextFromModelInfo(undefined)).toBeNull();
  });

  it('maps capabilities to supportsThinking', () => {
    expect(toModelInfo('a', ['completion', 'thinking'], 10)?.supportsThinking).toBe(true);
    expect(toModelInfo('a', ['completion'], 10)?.supportsThinking).toBe(false);
  });

  it('maps capabilities to supportsTools', () => {
    expect(toModelInfo('a', ['completion'], 10)).toEqual({ name: 'a', contextLength: 10, supportsTools: false, supportsThinking: false });
    expect(toModelInfo('a', ['embedding'], 10)).toBeNull();
  });
});
