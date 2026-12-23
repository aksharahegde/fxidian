import type { ModelInfo } from '../../src/ollama/models';
import { describe, expect, it } from 'vitest';
import { buildEngineOptions, type BackendDeps } from '../../src/backend/engine-options';
import { parseSettings } from '../../src/settings';
import { TurnRef } from '../../src/tools/turn';

const hooks = { onTransportError: () => undefined, onStaleCheckpoint: () => undefined };

function requestFor(thinking: string, supportsThinking: boolean): unknown {
  const info: ModelInfo = { name: 'a', contextLength: 8192, supportsTools: true, supportsThinking };
  const deps: BackendDeps = {
    wasm: new Uint8Array([0]),
    settings: () => parseSettings({ defaultModel: 'a', thinking }),
    baseInstructions: () => 'base',
    tools: () => [],
    turn: new TurnRef(),
    resolvePrompt: (text) => Promise.resolve(text),
    modelInfo: () => info,
  };
  const opts = buildEngineOptions(deps, { model: 'a', sessionId: 's', loadedContext: null, seed: null }, hooks);
  const provider = opts.provider;
  if (typeof provider !== 'object') throw new Error('expected custom provider');
  return provider.models?.['a']?.request;
}

describe('buildEngineOptions', () => {
  it('sends reasoning_effort none only when thinking is off for a thinking model', () => {
    expect(requestFor('off', true)).toEqual({ temperature: 0.7, reasoning_effort: 'none' });
    expect(requestFor('off', false)).toEqual({ temperature: 0.7 });
    expect(requestFor('show', true)).toEqual({ temperature: 0.7 });
    expect(requestFor('hide', true)).toEqual({ temperature: 0.7 });
  });

  it('passes deps.wasm through as the wasm option', () => {
    const wasm = new Uint8Array([0, 97, 115, 109]);
    const deps: BackendDeps = {
      wasm,
      settings: () => parseSettings({ defaultModel: 'a' }),
      baseInstructions: () => 'base',
      tools: () => [],
      turn: new TurnRef(),
      resolvePrompt: (text) => Promise.resolve(text),
      modelInfo: () => undefined,
    };
    const opts = buildEngineOptions(deps, { model: 'a', sessionId: 's', loadedContext: null, seed: null }, { onTransportError: () => undefined, onStaleCheckpoint: () => undefined });
    expect(opts.wasm).toBe(wasm);
  });
});
