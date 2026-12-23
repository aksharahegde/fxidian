import { describe, expect, it, vi } from 'vitest';
import { LibfxBackend, type BackendDeps } from '../../src/backend/libfx-backend';
import type { ChatEvent, PromptContext } from '../../src/backend/types';
import type { StoredMessage } from '../../src/history/types';
import { OllamaCorsError, OllamaUnreachableError } from '../../src/ollama/errors';
import { parseSettings } from '../../src/settings';
import { TurnRef } from '../../src/tools/turn';

type CreateEngine = NonNullable<BackendDeps['createEngine']>;
type EngineOptions = Parameters<CreateEngine>[0];
type Engine = Awaited<ReturnType<CreateEngine>>;
type Scripted = { type: string; [k: string]: unknown };

class FakeEngines {
  created: EngineOptions[] = [];
  events: string[] = [];
  script: Scripted[] = [];
  gate: Promise<void> | null = null;
  failNextCreate: Error | null = null;
  failQueue: Error[] = [];
  bytes = new Uint8Array([1, 2, 3]);

  create = (opts: EngineOptions): Promise<Engine> => {
    this.created.push(opts);
    this.events.push('create');
    const failure = this.failNextCreate ?? this.failQueue.shift() ?? null;
    this.failNextCreate = null;
    if (failure) return Promise.reject(failure);
    const events = this.events;
    const bytes = this.bytes;
    const script = (): Scripted[] => this.script;
    const gate = (): Promise<void> | null => this.gate;
    const engine = {
      sessionId: 's',
      prompt: () => {
        const turn = {
          async *[Symbol.asyncIterator]() {
            for (const ev of script()) {
              const g = gate();
              if (g) await g;
              if (ev.type === 'throw') throw ev.error;
              if (ev.type === 'transport') {
                opts.onEvent?.({ type: 'transport.error', error: String(ev.error) } as never);
                continue;
              }
              yield ev;
            }
          },
          result: Promise.resolve({ stopReason: 'end_turn' }),
        };
        return turn;
      },
      checkpoint: () => Promise.resolve(bytes),
      close: () => {
        events.push('close');
        return Promise.resolve();
      },
    };
    return Promise.resolve(engine as unknown as Engine);
  };
}

const ctx: PromptContext = { activePath: 'a.md', includeNote: false };
const long = (i: number): StoredMessage => ({ role: i % 2 ? 'assistant' : 'user', time: new Date(0), text: 'x'.repeat(2000), tools: [] });

function setup(overrides: { settings?: Record<string, unknown>; contextLength?: number; reachable?: boolean } = {}) {
  const fake = new FakeEngines();
  const turn = new TurnRef();
  const probe = vi.fn((baseUrl: string) => Promise.resolve(baseUrl !== '' && (overrides.reachable ?? true)));
  const onSessionReset = vi.fn();
  const deps: BackendDeps = {
    wasm: new Uint8Array([0, 97, 115, 109]),
    settings: () => parseSettings({ defaultModel: 'a', ...overrides.settings }),
    baseInstructions: () => 'base',
    tools: () => [],
    turn,
    resolvePrompt: (text) => Promise.resolve(text),
    modelInfo: () => ({ name: 'a', contextLength: overrides.contextLength ?? 40960, supportsTools: true, supportsThinking: false }),
    createEngine: fake.create,
    probe,
    onSessionReset,
  };
  return { fake, turn, backend: new LibfxBackend(deps), deps, probe, onSessionReset };
}

async function collect(it: AsyncIterable<ChatEvent>): Promise<ChatEvent[]> {
  const out: ChatEvent[] = [];
  for await (const ev of it) out.push(ev);
  return out;
}

describe('LibfxBackend', () => {
  it('maps events, sets and clears the turn ref', async () => {
    const { fake, turn, backend } = setup();
    fake.script = [
      { type: 'reasoning_delta', delta: 'r' },
      { type: 'tool_start', id: 't', name: 'read_note', input: {} },
      { type: 'tool_end', id: 't', name: 'read_note', isError: false },
      { type: 'text_delta', delta: 'hi' },
    ];
    const seen: (string | null)[] = [];
    const events: ChatEvent[] = [];
    for await (const ev of backend.send('q', ctx, new AbortController().signal)) {
      seen.push(turn.current?.activePath ?? null);
      events.push(ev);
    }
    expect(events.map((e) => e.type)).toEqual(['reasoning', 'tool_start', 'tool_end', 'text', 'done']);
    expect(events.at(-1)).toEqual({ type: 'done', stopReason: 'end_turn' });
    expect(seen.every((p) => p === 'a.md')).toBe(true);
    expect(turn.current).toBeNull();
  });

  it('rejects a second send while one runs', async () => {
    const { fake, backend } = setup();
    let release: () => void = () => undefined;
    fake.gate = new Promise<void>((r) => {
      release = r;
    });
    fake.script = [{ type: 'text_delta', delta: 'x' }];
    const first = collect(backend.send('q', ctx, new AbortController().signal));
    await new Promise((r) => setTimeout(r, 0));
    await expect(collect(backend.send('q2', ctx, new AbortController().signal))).rejects.toThrow('busy');
    release();
    await first;
  });

  it('setModel checkpoints, closes, and recreates with bytes', async () => {
    const { fake, backend } = setup();
    await collect(backend.send('q', ctx, new AbortController().signal));
    await backend.setModel('b');
    expect(fake.events).toEqual(['create', 'close', 'create']);
    const last = fake.created.at(-1);
    expect(last?.model).toBe('b');
    expect(last?.checkpoint).toBe(fake.bytes);
  });

  it('falls back to transcript on FxJournalVersionError', async () => {
    const { fake, backend } = setup();
    const err = new Error('old');
    err.name = 'FxJournalVersionError';
    fake.failNextCreate = err;
    await backend.reset({ kind: 'checkpoint', bytes: new Uint8Array([9]), fallback: [long(0)] }, 'chat_00');
    expect(fake.created).toHaveLength(2);
    expect(fake.created[1]?.checkpoint).toBeUndefined();
    const instr = fake.created[1]?.instructions as string[];
    expect(instr[1]?.startsWith('Previous conversation')).toBe(true);
  });

  it('falls back when checkpoint.mismatch reports a version change', async () => {
    const { fake, backend } = setup();
    const create = fake.create;
    let first = true;
    fake.create = async (opts) => {
      if (first) {
        first = false;
        opts.onEvent?.({ type: 'checkpoint.mismatch', changed: ['toolSchemaHash'] } as never);
      }
      return create(opts);
    };
    (backend as unknown as { deps: BackendDeps }).deps.createEngine = fake.create;
    await backend.reset({ kind: 'checkpoint', bytes: new Uint8Array([9]), fallback: [long(0)] }, 'chat_00');
    expect(fake.events).toEqual(['create', 'close', 'create']);
  });

  it('keeps transcript instructions within 64 KiB', async () => {
    const { fake, backend } = setup();
    await backend.reset({ kind: 'transcript', messages: Array.from({ length: 500 }, (_, i) => long(i)) }, 'chat_00');
    const instr = fake.created[0]?.instructions as string[];
    expect(instr).toHaveLength(2);
    expect(new TextEncoder().encode(instr.join('')).length).toBeLessThanOrEqual(65536);
  });

  it('builds provider options', async () => {
    const { fake, deps, backend } = setup();
    await collect(backend.send('q', ctx, new AbortController().signal));
    const o = fake.created[0];
    expect(o?.provider).toMatchObject({ baseUrl: 'http://127.0.0.1:11434/v1' });
    expect(o?.wasm).toBe(deps.wasm);
    expect(o?.fetch).toBeDefined();
  });

  it('maps transport TypeError plus a failed turn to OllamaCorsError when the probe succeeds', async () => {
    const { fake, backend, probe } = setup({ reachable: true });
    fake.script = [
      { type: 'transport', error: 'TypeError' },
      { type: 'throw', error: new Error('turn failed') },
    ];
    await expect(collect(backend.send('q', ctx, new AbortController().signal))).rejects.toBeInstanceOf(OllamaCorsError);
    expect(probe).toHaveBeenCalledWith('http://127.0.0.1:11434');
  });

  it('maps transport TypeError plus a failed turn to OllamaUnreachableError when the probe fails', async () => {
    const { fake, backend } = setup({ reachable: false });
    fake.script = [
      { type: 'transport', error: 'TypeError' },
      { type: 'throw', error: new Error('turn failed') },
    ];
    await expect(collect(backend.send('q', ctx, new AbortController().signal))).rejects.toBeInstanceOf(OllamaUnreachableError);
  });

  it('does not probe when the turn ends cleanly after a transport retry', async () => {
    const { fake, backend, probe } = setup();
    fake.script = [{ type: 'transport', error: 'TypeError' }, { type: 'text_delta', delta: 'ok' }];
    const events = await collect(backend.send('q', ctx, new AbortController().signal));
    expect(events.at(-1)).toEqual({ type: 'done', stopReason: 'end_turn' });
    expect(probe).not.toHaveBeenCalled();
  });

  it('clears the transport flag between turns', async () => {
    const { fake, backend, probe } = setup();
    fake.script = [{ type: 'transport', error: 'TypeError' }, { type: 'throw', error: new Error('x') }];
    await expect(collect(backend.send('q', ctx, new AbortController().signal))).rejects.toBeInstanceOf(OllamaCorsError);
    fake.script = [{ type: 'throw', error: new Error('plain') }];
    probe.mockClear();
    await expect(collect(backend.send('q', ctx, new AbortController().signal))).rejects.toThrow('plain');
    expect(probe).not.toHaveBeenCalled();
  });

  it('rethrows unrelated errors unchanged', async () => {
    const { fake, backend } = setup();
    const boom = new Error('boom');
    fake.script = [{ type: 'throw', error: boom }];
    await expect(collect(backend.send('q', ctx, new AbortController().signal))).rejects.toBe(boom);
  });

  it('falls back to the transcript for any checkpoint error', async () => {
    const { fake, backend } = setup();
    fake.failNextCreate = new Error('corrupt journal');
    await backend.reset({ kind: 'checkpoint', bytes: new Uint8Array([9]), fallback: [long(0)] }, 'chat_00');
    expect(fake.created).toHaveLength(2);
    expect(fake.created[1]?.checkpoint).toBeUndefined();
    const instr = fake.created[1]?.instructions as string[];
    expect(instr[1]).toContain('User: ' + 'x'.repeat(50));
  });

  it('rethrows when the transcript-seeded create also fails', async () => {
    const { fake, backend } = setup();
    fake.failQueue = [new Error('corrupt'), new Error('wasm broken')];
    await expect(
      backend.reset({ kind: 'checkpoint', bytes: new Uint8Array([9]), fallback: [long(0)] }, 'chat_00'),
    ).rejects.toThrow('wasm broken');
  });

  it('cancels immediately when the signal is already aborted', async () => {
    const { fake, backend } = setup();
    const controller = new AbortController();
    controller.abort();
    const events = await collect(backend.send('q', ctx, controller.signal));
    expect(events).toEqual([{ type: 'done', stopReason: 'cancelled' }]);
    expect(fake.created).toHaveLength(0);
  });

  it('caps the context window at 8192 unless numCtx is set', async () => {
    const capped = setup({ contextLength: 40960 });
    await capped.backend.reset(undefined, 'c1');
    expect(JSON.stringify(capped.fake.created[0]?.provider)).toContain('"contextWindow":8192');
    const small = setup({ contextLength: 2048 });
    await small.backend.reset(undefined, 'c1');
    expect(JSON.stringify(small.fake.created[0]?.provider)).toContain('"contextWindow":2048');
    const custom = setup({ contextLength: 40960, settings: { numCtx: 16384 } });
    await custom.backend.reset(undefined, 'c1');
    expect(JSON.stringify(custom.fake.created[0]?.provider)).toContain('"contextWindow":16384');
  });

  it('budgets the resume transcript at 40% of the effective window', async () => {
    const { fake, backend } = setup({ contextLength: 40960 });
    await backend.reset({ kind: 'transcript', messages: Array.from({ length: 500 }, (_, i) => long(i)) }, 'c1');
    const instr = fake.created[0]?.instructions as string[];
    expect(Math.ceil((instr[1] ?? '').length / 4)).toBeLessThanOrEqual(Math.floor(8192 * 0.4));
  });

  it('notifies session reset on reset, setModel and failed sends', async () => {
    const { fake, backend, onSessionReset } = setup();
    await backend.reset(undefined, 'c1');
    expect(onSessionReset).toHaveBeenCalledTimes(1);
    await backend.setModel('b');
    expect(onSessionReset).toHaveBeenCalledTimes(2);
    fake.script = [{ type: 'throw', error: new Error('boom') }];
    await expect(collect(backend.send('q', ctx, new AbortController().signal))).rejects.toThrow('boom');
    expect(onSessionReset).toHaveBeenCalledTimes(3);
  });

  it('uses the given sessionId on checkpoint and fallback paths', async () => {
    const { fake, backend } = setup();
    await backend.reset({ kind: 'checkpoint', bytes: new Uint8Array([9]), fallback: [long(0)] }, 'chat_01');
    expect(fake.created[0]?.sessionId).toBe('chat_01');
    const err = new Error('old');
    err.name = 'FxJournalVersionError';
    fake.failNextCreate = err;
    await backend.reset({ kind: 'checkpoint', bytes: new Uint8Array([9]), fallback: [long(0)] }, 'chat_02');
    expect(fake.created.slice(1).map((o) => o.sessionId)).toEqual(['chat_02', 'chat_02']);
  });

  it('setModel failure retries under the old model with the same bytes', async () => {
    const { fake, backend } = setup();
    await collect(backend.send('q', ctx, new AbortController().signal));
    fake.failQueue = [new Error('create failed')];
    await expect(backend.setModel('b')).rejects.toThrow('create failed');
    const last = fake.created.at(-1);
    expect(last?.model).toBe('a');
    expect(last?.checkpoint).toBe(fake.bytes);
  });

  it('keeps bytes for the next send when both setModel creates fail', async () => {
    const { fake, backend } = setup();
    await collect(backend.send('q', ctx, new AbortController().signal));
    fake.failQueue = [new Error('one'), new Error('two')];
    await expect(backend.setModel('b')).rejects.toThrow('one');
    await collect(backend.send('q2', ctx, new AbortController().signal));
    const last = fake.created.at(-1);
    expect(last?.model).toBe('a');
    expect(last?.checkpoint).toBe(fake.bytes);
  });

  describe('loaded context size', () => {
    const windowOf = (o: EngineOptions | undefined): number | undefined =>
      typeof o?.provider === 'object' ? o.provider.models?.a?.contextWindow : undefined;

    it('caps the window, even numCtx, at what Ollama loaded', async () => {
      const { fake, backend, deps } = setup({ settings: { numCtx: 16384 } });
      const resolvePrompt = vi.fn((text: string) => Promise.resolve(text));
      Object.assign(deps, { resolvePrompt, loadedContext: () => Promise.resolve(4096) });
      await collect(backend.send('q', ctx, new AbortController().signal));
      expect(windowOf(fake.created[0])).toBe(4096);
      expect(resolvePrompt).toHaveBeenCalledWith('q', ctx, 4096);
    });

    it('recreates the engine from a checkpoint with a re-trimmed transcript when the size changes', async () => {
      const { fake, backend, deps } = setup();
      await backend.reset({ kind: 'transcript', messages: Array.from({ length: 50 }, (_, i) => long(i)) }, 'c1');
      deps.loadedContext = () => Promise.resolve(4096);
      await collect(backend.send('q', ctx, new AbortController().signal));
      await collect(backend.send('q', ctx, new AbortController().signal));
      expect(fake.created).toHaveLength(2);
      expect(fake.created[1]?.checkpoint).toEqual(fake.bytes);
      const seedLength = (o: EngineOptions | undefined): number => o?.instructions?.[1]?.length ?? 0;
      expect(seedLength(fake.created[1])).toBeGreaterThan(0);
      expect(seedLength(fake.created[1])).toBeLessThan(seedLength(fake.created[0]) * 0.6);
    });

    it('can be stopped while the model is loading', async () => {
      const { fake, backend, deps } = setup();
      deps.loadedContext = () => new Promise(() => undefined);
      const abort = new AbortController();
      const events = collect(backend.send('q', ctx, abort.signal));
      abort.abort();
      expect(await events).toEqual([{ type: 'done', stopReason: 'cancelled' }]);
      expect(fake.created).toHaveLength(0);
    });
  });
});
