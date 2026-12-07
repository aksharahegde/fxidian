import { createFxEngine, type FxEngine } from 'libfx';
import type { StoredMessage } from '../history/types';
import { buildEngineOptions, contextWindow, renderSeed, type BackendDeps, type OptionsState } from './engine-options';
import { mapTurnEvent } from './event-map';
import { TransportWatch } from './transport-watch';
import type { ChatBackend, ChatEvent, PromptContext, SessionSeed } from './types';

export { supportsJspi } from 'libfx';
export type { BackendDeps } from './engine-options';

export class LibfxBackend implements ChatBackend {
  private engine: FxEngine | null = null;
  private readonly state: OptionsState;
  private running: AbortController | null = null;
  private readonly transport = new TransportWatch();
  private staleCheckpoint = false;
  private pendingCheckpoint: Uint8Array | null = null;

  constructor(private readonly deps: BackendDeps) {
    this.state = { model: deps.settings().defaultModel, sessionId: crypto.randomUUID(), transcript: null };
  }

  private async create(checkpoint?: Uint8Array): Promise<FxEngine> {
    this.staleCheckpoint = false;
    const create = this.deps.createEngine ?? createFxEngine;
    const onTransportError = (m: string): void => {
      this.transport.note(m);
    };
    const onStaleCheckpoint = (): void => {
      this.staleCheckpoint = true;
    };
    return create(buildEngineOptions(this.deps, this.state, { onTransportError, onStaleCheckpoint }, checkpoint));
  }

  private async ensureEngine(): Promise<FxEngine> {
    if (!this.engine) {
      this.engine = await this.create(this.pendingCheckpoint ?? undefined);
      this.pendingCheckpoint = null;
    }
    return this.engine;
  }

  async *send(text: string, ctx: PromptContext, signal: AbortSignal): AsyncGenerator<ChatEvent> {
    if (this.running) throw new Error('busy');
    const controller = (this.running = new AbortController());
    const forward = (): void => {
      controller.abort();
    };
    signal.addEventListener('abort', forward);
    this.deps.turn.current = { activePath: ctx.activePath };
    this.transport.reset();
    try {
      if (signal.aborted) {
        yield { type: 'done', stopReason: 'cancelled' };
        return;
      }
      const engine = await this.ensureEngine();
      const prompt = await this.deps.resolvePrompt(text, ctx, contextWindow(this.deps, this.state.model));
      const turn = engine.prompt(prompt, { signal: controller.signal });
      for await (const ev of turn) {
        const mapped = mapTurnEvent(ev);
        if (mapped) yield mapped;
      }
      const result = await turn.result;
      if (this.transport.endedBadly(result.stopReason)) {
        throw new Error(`Turn ended with ${result.stopReason}`);
      }
      yield { type: 'done', stopReason: result.stopReason };
    } catch (e) {
      this.deps.onSessionReset?.();
      if (controller.signal.aborted) throw e;
      throw await this.transport.classify(e, this.deps);
    } finally {
      signal.removeEventListener('abort', forward);
      this.deps.turn.current = null;
      this.running = null;
    }
  }

  async setModel(id: string): Promise<void> {
    if (this.running) throw new Error('busy');
    this.deps.onSessionReset?.();
    if (!this.engine) {
      this.state.model = id;
      return;
    }
    const bytes = await this.engine.checkpoint();
    await this.engine.close();
    this.engine = null;
    const previous = this.state.model;
    this.state.model = id;
    try {
      this.engine = await this.create(bytes);
    } catch (e) {
      this.state.model = previous;
      try {
        this.engine = await this.create(bytes);
      } catch {
        this.pendingCheckpoint = bytes;
      }
      throw e;
    }
  }

  async reset(seed: SessionSeed | undefined, sessionId: string): Promise<void> {
    await this.close();
    this.deps.onSessionReset?.();
    this.pendingCheckpoint = null;
    this.state.sessionId = sessionId;
    this.state.transcript = null;
    if (seed?.kind === 'checkpoint') {
      await this.restore(seed.bytes, seed.fallback);
      return;
    }
    if (seed) this.state.transcript = this.render(seed.messages);
    this.engine = await this.create();
  }

  private render = (messages: StoredMessage[]): string => renderSeed(this.deps, this.state.model, messages);

  private async restore(bytes: Uint8Array, fallback: StoredMessage[]): Promise<void> {
    try {
      const engine = await this.create(bytes);
      if (!this.staleCheckpoint) {
        this.engine = engine;
        return;
      }
      await engine.close();
    } catch {
      // Any checkpoint failure falls back to the transcript seed below.
    }
    this.state.transcript = this.render(fallback);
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
    await engine?.close();
  }
}
