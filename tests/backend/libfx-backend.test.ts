import { describe, expect, it } from 'vitest';
import { LibfxBackend, type BackendDeps } from '../../src/backend/libfx-backend';
import type { ChatEvent, PromptContext } from '../../src/backend/types';
import type { StoredMessage } from '../../src/history/types';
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
  bytes = new Uint8Array([1, 2, 3]);

  create = (opts: EngineOptions): Promise<Engine> => {
    this.created.push(opts);
    this.events.push('create');
    if (this.failNextCreate) {
      const err = this.failNextCreate;
      this.failNextCreate = null;
      return Promise.reject(err);
    }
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

function setup() {
  const fake = new FakeEngines();
  const turn = new TurnRef();
  const deps: BackendDeps = {
    wasmUrl: 'app://wasm',
    settings: () => parseSettings({ defaultModel: 'a' }),
    baseInstructions: () => 'base',
    tools: () => [],
    turn,
    resolvePrompt: (text) => Promise.resolve(text),
    modelInfo: () => ({ name: 'a', contextLength: 40960, supportsTools: true }),
    createEngine: fake.create,
  };
  return { fake, turn, backend: new LibfxBackend(deps), deps };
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
    await backend.reset({ kind: 'checkpoint', bytes: new Uint8Array([9]), fallback: [long(0)] });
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
    await backend.reset({ kind: 'checkpoint', bytes: new Uint8Array([9]), fallback: [long(0)] });
    expect(fake.events).toEqual(['create', 'close', 'create']);
  });

  it('keeps transcript instructions within 64 KiB', async () => {
    const { fake, backend } = setup();
    await backend.reset({ kind: 'transcript', messages: Array.from({ length: 500 }, (_, i) => long(i)) });
    const instr = fake.created[0]?.instructions as string[];
    expect(instr).toHaveLength(2);
    expect(new TextEncoder().encode(instr.join('')).length).toBeLessThanOrEqual(65536);
  });

  it('builds provider options', async () => {
    const { fake, deps, backend } = setup();
    await collect(backend.send('q', ctx, new AbortController().signal));
    const o = fake.created[0];
    expect(o?.provider).toMatchObject({ baseUrl: 'http://127.0.0.1:11434/v1' });
    expect(o?.wasm).toBe(deps.wasmUrl);
    expect(o?.fetch).toBeDefined();
  });
});
