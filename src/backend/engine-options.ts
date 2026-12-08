import type { FxBrowserEngineOptions, FxEngine, FxHostTool } from 'libfx';
import { renderTranscript, seedLimits } from '../history/seed';
import type { StoredMessage } from '../history/types';
import type { ModelInfo } from '../ollama/models';
import type { FxidianSettings } from '../settings';
import type { TurnRef } from '../tools/turn';
import type { FxHostToolLike } from '../tools/types';
import type { PromptContext } from './types';

export interface BackendDeps {
  wasm: Uint8Array;
  settings: () => FxidianSettings;
  baseInstructions: () => string;
  tools: () => FxHostToolLike[];
  turn: TurnRef;
  resolvePrompt: (text: string, ctx: PromptContext, contextTokens: number) => Promise<string>;
  modelInfo: (id: string) => ModelInfo | undefined;
  createEngine?: (opts: FxBrowserEngineOptions) => Promise<FxEngine>;
  probe?: (baseUrl: string) => Promise<boolean>;
  onSessionReset?: () => void;
}


export interface OptionsState {
  model: string;
  sessionId: string;
  transcript: string | null;
}

export interface OptionsHooks {
  onTransportError: (message: string) => void;
  onStaleCheckpoint: () => void;
}

const FALLBACK_CONTEXT = 8192;
const encoder = new TextEncoder();

export function renderSeed(deps: BackendDeps, model: string, messages: StoredMessage[]): string {
  const baseBytes = encoder.encode(deps.baseInstructions()).length;
  return renderTranscript(messages, seedLimits(contextWindow(deps, model), baseBytes));
}

export function contextWindow(deps: BackendDeps, model: string): number {
  const numCtx = deps.settings().numCtx;
  if (numCtx !== null) return numCtx;
  return Math.min(deps.modelInfo(model)?.contextLength ?? FALLBACK_CONTEXT, FALLBACK_CONTEXT);
}

export function buildEngineOptions(
  deps: BackendDeps,
  state: OptionsState,
  hooks: OptionsHooks,
  checkpoint?: Uint8Array,
): FxBrowserEngineOptions {
  const { ollamaBaseUrl, temperature, thinking } = deps.settings();
  const info = deps.modelInfo(state.model);
  const tools: FxHostTool<unknown>[] = deps.tools().map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
    idempotent: t.idempotent,
    writes: t.writes,
    execute: (input, context) => t.execute(input, context),
  }));
  const instructions = [deps.baseInstructions()];
  if (state.transcript) instructions.push(state.transcript);
  return {
    provider: {
      name: 'ollama',
      baseUrl: ollamaBaseUrl + '/v1',
      models: {
        [state.model]: {
          contextWindow: contextWindow(deps, state.model),
          supportsToolUse: info?.supportsTools ?? true,
          request: thinking === 'off' && info?.supportsThinking === true ? { temperature, reasoning_effort: 'none' } : { temperature },
        },
      },
    },
    model: state.model,
    instructions,
    tools,
    fetch: (input, init) => window.fetch(input, init),
    wasm: deps.wasm,
    sessionId: state.sessionId,
    checkpoint,
    onEvent: (event) => {
      if (event.type === 'transport.error') hooks.onTransportError(event.error);
      if (
        event.type === 'checkpoint.mismatch' &&
        (event.changed.includes('libfxVersion') || event.changed.includes('toolSchemaHash'))
      ) {
        hooks.onStaleCheckpoint();
      }
    },
  };
}
