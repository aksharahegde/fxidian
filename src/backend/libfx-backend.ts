import {
  createFxEngine,
  FxJournalVersionError,
  type FxBrowserEngineOptions,
  type FxEngine,
  type FxHostTool,
} from 'libfx';
import { OllamaCorsError } from '../ollama/errors';
import type { ModelInfo } from '../ollama/models';
import { renderTranscript, seedLimits } from '../history/seed';
import type { StoredMessage } from '../history/types';
import type { FxidianSettings } from '../settings';
import type { FxHostToolLike } from '../tools/types';
import type { TurnRef } from '../tools/turn';
import { mapTurnEvent } from './event-map';
import type { ChatBackend, ChatEvent, PromptContext, SessionSeed } from './types';

export { supportsJspi } from 'libfx';

export interface BackendDeps {
  wasmUrl: string;
  settings: () => FxidianSettings;
  baseInstructions: () => string;
  tools: () => FxHostToolLike[];
  turn: TurnRef;
  resolvePrompt: (text: string, ctx: PromptContext, contextTokens: number) => Promise<string>;
  modelInfo: (id: string) => ModelInfo | undefined;
  createEngine?: (opts: FxBrowserEngineOptions) => Promise<FxEngine>;
}

const FALLBACK_CONTEXT = 8192;
const encoder = new TextEncoder();

function isJournalVersionError(e: unknown): boolean {
  return e instanceof FxJournalVersionError || (e instanceof Error && e.name === 'FxJournalVersionError');
}

function mentionsFetchFailure(message: string): boolean {
  return message.includes('Failed to fetch');
}

export class LibfxBackend implements ChatBackend {
  private engine: FxEngine | null = null;
  private model: string;
  private sessionId: string = crypto.randomUUID();
  private transcript: string | null = null;
  private running: AbortController | null = null;
  private transportError = '';
  private staleCheckpoint = false;

  constructor(private readonly deps: BackendDeps) {
    this.model = deps.settings().defaultModel;
  }

  private contextWindow(): number {
    const known = this.deps.modelInfo(this.model)?.contextLength ?? FALLBACK_CONTEXT;
    const cap = this.deps.settings().numCtx;
    return cap === null ? known : Math.min(known, cap);
  }

  private engineOptions(checkpoint?: Uint8Array): FxBrowserEngineOptions {
    const { ollamaBaseUrl, temperature } = this.deps.settings();
    const info = this.deps.modelInfo(this.model);
    const tools: FxHostTool<unknown>[] = this.deps.tools().map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      idempotent: t.idempotent,
      writes: t.writes,
      execute: (input, context) => t.execute(input, context),
    }));
    const instructions = [this.deps.baseInstructions()];
    if (this.transcript) instructions.push(this.transcript);
    return {
      provider: {
        name: 'ollama',
        baseUrl: ollamaBaseUrl + '/v1',
        models: {
          [this.model]: {
            contextWindow: this.contextWindow(),
            supportsToolUse: info?.supportsTools ?? true,
            request: { temperature },
          },
        },
      },
      model: this.model,
      instructions,
      tools,
      fetch: (input, init) => window.fetch(input, init),
      wasm: this.deps.wasmUrl,
      sessionId: this.sessionId,
      checkpoint,
      onEvent: (event) => {
        if (event.type === 'transport.error') this.transportError = event.error;
        if (
          event.type === 'checkpoint.mismatch' &&
          (event.changed.includes('libfxVersion') || event.changed.includes('toolSchemaHash'))
        ) {
          this.staleCheckpoint = true;
        }
      },
    };
  }

  private async create(checkpoint?: Uint8Array): Promise<FxEngine> {
    this.staleCheckpoint = false;
    const create = this.deps.createEngine ?? createFxEngine;
    return create(this.engineOptions(checkpoint));
  }

  private async ensureEngine(): Promise<FxEngine> {
    this.engine ??= await this.create();
    return this.engine;
  }

  async *send(text: string, ctx: PromptContext, signal: AbortSignal): AsyncGenerator<ChatEvent> {
    if (this.running) throw new Error('busy');
    const controller = new AbortController();
    this.running = controller;
    const forward = (): void => {
      controller.abort();
    };
    signal.addEventListener('abort', forward);
    this.deps.turn.current = { activePath: ctx.activePath };
    this.transportError = '';
    try {
      const engine = await this.ensureEngine();
      const prompt = await this.deps.resolvePrompt(text, ctx, this.contextWindow());
      const turn = engine.prompt(prompt, { signal: controller.signal });
      for await (const ev of turn) {
        const mapped = mapTurnEvent(ev);
        if (mapped) yield mapped;
      }
      const result = await turn.result;
      yield { type: 'done', stopReason: result.stopReason };
    } catch (e) {
      const message = e instanceof TypeError ? e.message : this.transportError;
      if (mentionsFetchFailure(message)) throw new OllamaCorsError();
      throw e;
    } finally {
      signal.removeEventListener('abort', forward);
      this.deps.turn.current = null;
      this.running = null;
    }
  }

  async setModel(id: string): Promise<void> {
    if (this.running) throw new Error('busy');
    if (!this.engine) {
      this.model = id;
      return;
    }
    const bytes = await this.engine.checkpoint();
    await this.engine.close();
    this.engine = null;
    this.model = id;
    this.engine = await this.create(bytes);
  }

  async reset(seed?: SessionSeed): Promise<void> {
    await this.close();
    this.sessionId = crypto.randomUUID();
    this.transcript = null;
    if (seed?.kind === 'checkpoint') {
      await this.restore(seed.bytes, seed.fallback);
      return;
    }
    if (seed) this.transcript = this.render(seed.messages);
    this.engine = await this.create();
  }

  private render(messages: StoredMessage[]): string {
    const baseBytes = encoder.encode(this.deps.baseInstructions()).length;
    return renderTranscript(messages, seedLimits(this.contextWindow(), baseBytes));
  }

  private async restore(bytes: Uint8Array, fallback: StoredMessage[]): Promise<void> {
    try {
      const engine = await this.create(bytes);
      if (!this.staleCheckpoint) {
        this.engine = engine;
        return;
      }
      await engine.close();
    } catch (e) {
      if (!isJournalVersionError(e)) throw e;
    }
    this.transcript = this.render(fallback);
    this.engine = await this.create();
  }

  async checkpoint(): Promise<Uint8Array> {
    if (this.running) throw new Error('busy');
    return (await this.ensureEngine()).checkpoint();
  }

  async close(): Promise<void> {
    this.running?.abort();
    const engine = this.engine;
    this.engine = null;
    if (engine) await engine.close();
  }
}
