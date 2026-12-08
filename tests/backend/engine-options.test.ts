import { describe, expect, it } from 'vitest';
import { buildEngineOptions, type BackendDeps } from '../../src/backend/engine-options';
import { parseSettings } from '../../src/settings';
import { TurnRef } from '../../src/tools/turn';

describe('buildEngineOptions', () => {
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
    const opts = buildEngineOptions(deps, { model: 'a', sessionId: 's', transcript: null }, { onTransportError: () => undefined, onStaleCheckpoint: () => undefined });
    expect(opts.wasm).toBe(wasm);
  });
});
