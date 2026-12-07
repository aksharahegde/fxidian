import { FxJournalVersionError, type FxBrowserEngineOptions, type FxHostTool } from 'libfx';
import { renderTranscript, seedLimits } from '../history/seed';
import type { StoredMessage } from '../history/types';
import type { BackendDeps } from './libfx-backend';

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

export function isJournalVersionError(e: unknown): boolean {
  return e instanceof FxJournalVersionError || (e instanceof Error && e.name === 'FxJournalVersionError');
}

export function mentionsFetchFailure(message: string): boolean {
  return message.includes('Failed to fetch');
}

export function renderSeed(deps: BackendDeps, model: string, messages: StoredMessage[]): string {
  const baseBytes = encoder.encode(deps.baseInstructions()).length;
  return renderTranscript(messages, seedLimits(contextWindow(deps, model), baseBytes));
}

export function contextWindow(deps: BackendDeps, model: string): number {
  const known = deps.modelInfo(model)?.contextLength ?? FALLBACK_CONTEXT;
  const cap = deps.settings().numCtx;
  return cap === null ? known : Math.min(known, cap);
}

export function buildEngineOptions(
  deps: BackendDeps,
  state: OptionsState,
  hooks: OptionsHooks,
  checkpoint?: Uint8Array,
): FxBrowserEngineOptions {
  const { ollamaBaseUrl, temperature } = deps.settings();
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
          request: { temperature },
        },
      },
    },
    model: state.model,
    instructions,
    tools,
    fetch: (input, init) => window.fetch(input, init),
    wasm: deps.wasmUrl,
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
