import { MarkdownView, Notice, Plugin, normalizePath } from 'obsidian';
import { createFxEngine, supportsJspi, type FxBrowserEngineOptions, type FxEngine, type FxHostTool } from 'libfx';

const OLLAMA = 'http://127.0.0.1:11434';
const MODEL = 'qwen3:8b';
const LOG_FILE = 'fxidian-spike-log.md';

type Step = { step: string; ok: boolean; ms: number; detail: string };

export default class SpikePlugin extends Plugin {
  private steps: Step[] = [];

  async onload(): Promise<void> {
    await this.app.vault.adapter.write(normalizePath((this.manifest.dir ?? '') + '/loaded.txt'), 'loaded ' + new Date().toISOString() + '\n');
    this.addCommand({ id: 'run', name: 'Run phase 0 spike', callback: () => void this.run() });
    this.addRibbonIcon('flask-conical', 'Run fxidian spike', () => void this.run());
  }

  private async record<T>(step: string, fn: () => Promise<T>, describe: (v: T) => string): Promise<T | null> {
    const t0 = performance.now();
    try {
      const v = await fn();
      this.steps.push({ step, ok: true, ms: Math.round(performance.now() - t0), detail: describe(v) });
      await this.writeLog(false);
      return v;
    } catch (e) {
      const err = e instanceof Error ? e.name + ': ' + e.message : String(e);
      this.steps.push({ step, ok: false, ms: Math.round(performance.now() - t0), detail: err });
      await this.writeLog(false);
      return null;
    }
  }

  private wasmUrl(): string {
    return this.app.vault.adapter.getResourcePath(normalizePath((this.manifest.dir ?? '') + '/fx-core.wasm'));
  }

  private async wasmBytes(): Promise<Uint8Array> {
    const buf = await this.app.vault.adapter.readBinary(normalizePath((this.manifest.dir ?? '') + '/fx-core.wasm'));
    return new Uint8Array(buf);
  }

  private options(wasm: FxBrowserEngineOptions['wasm'], executionIds: string[], restore?: { checkpoint: Uint8Array; sessionId: string }): FxBrowserEngineOptions {
    const tool: FxHostTool<Record<string, never>> = {
      name: 'get_active_note',
      description: 'Returns the path and content of the note the user has open.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      idempotent: true,
      execute: async (_input, ctx) => {
        executionIds.push(ctx.executionId);
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        const file = view?.file ?? null;
        if (!file) return { path: null, content: '' };
        return { path: file.path, content: (await this.app.vault.cachedRead(file)).slice(0, 4000) };
      },
    };
    return {
      provider: { name: 'ollama', baseUrl: OLLAMA + '/v1', models: { [MODEL]: { contextWindow: 40960, supportsToolUse: true } } },
      model: MODEL,
      instructions: 'You are a note assistant inside Obsidian. Use tools when asked about the open note.',
      tools: [tool],
      fetch: (input, init) => window.fetch(input, init),
      wasm,
      checkpoint: restore?.checkpoint,
      sessionId: restore?.sessionId,
    };
  }

  private async drain(engine: FxEngine, prompt: string): Promise<string> {
    const counts: Record<string, number> = {};
    let text = '';
    const toolEvents: string[] = [];
    const turn = engine.prompt(prompt);
    for await (const ev of turn) {
      counts[ev.type] = (counts[ev.type] ?? 0) + 1;
      if (ev.type === 'text_delta') text += ev.delta;
      if (ev.type === 'tool_start' || ev.type === 'tool_end') toolEvents.push(ev.type + ':' + ev.id + ':' + ev.name);
    }
    const result = await turn.result;
    return JSON.stringify({ counts, toolEvents, stopReason: result.stopReason, text: text.trim().slice(0, 300) });
  }

  private async run(): Promise<void> {
    try {
      await this.runSteps();
    } catch (e) {
      this.steps.push({ step: 'uncaught', ok: false, ms: 0, detail: e instanceof Error ? e.name + ': ' + e.message + ' ' + (e.stack ?? '') : String(e) });
    }
    await this.writeLog(true);
  }

  private async runSteps(): Promise<void> {
    this.steps = [];
    new Notice('fxidian spike running...');
    await this.record('supportsJspi', async () => supportsJspi(), (v) => String(v));
    await this.record('fetch /api/tags (CORS check)', async () => {
      const r = await window.fetch(OLLAMA + '/api/tags');
      return r.status;
    }, (s) => 'status ' + s);

    const ids: string[] = [];
    let engine = await this.record('createFxEngine (wasm via resource URL)', () => createFxEngine(this.options(this.wasmUrl(), ids)), (e) => 'session ' + e.sessionId + ' url ' + this.wasmUrl());
    if (!engine) {
      engine = await this.record('createFxEngine (wasm via readBinary bytes)', async () => createFxEngine(this.options(await this.wasmBytes(), ids)), (e) => 'session ' + e.sessionId);
    }
    if (engine) {
      const e1 = engine;
      await this.record('turn 1: tool call + stream', () => this.drain(e1, 'Call get_active_note, then summarize the note in one sentence.'), (v) => v);
      this.steps.push({ step: 'tool executionIds', ok: ids.length > 0, ms: 0, detail: JSON.stringify(ids) });
      const bytes = await this.record('checkpoint()', () => e1.checkpoint(), (b) => b.length + ' bytes');
      const sessionId = e1.sessionId;
      await this.record('close()', () => e1.close(), () => 'closed');
      if (bytes) {
        const e2 = await this.record('createFxEngine (restore checkpoint)', async () => createFxEngine(this.options(await this.wasmBytes(), ids, { checkpoint: bytes, sessionId })), (e) => 'session ' + e.sessionId);
        if (e2) {
          await this.record('turn 2: memory after restore', () => this.drain(e2, 'What was the path of the note you read? Reply with the path only.'), (v) => v);
          const ac = new AbortController();
          await this.record('turn 3: abort mid-stream', async () => {
            const turn = e2.prompt('Write 300 words about note taking.', { signal: ac.signal });
            let n = 0;
            for await (const ev of turn) { if (ev.type === 'text_delta' || ev.type === 'reasoning_delta') { n++; if (n === 5) ac.abort(); } }
            return (await turn.result).stopReason;
          }, (r) => 'stopReason ' + r);
          await this.record('close() 2', () => e2.close(), () => 'closed');
        }
      }
    }
  }

  private async writeLog(final: boolean): Promise<void> {
    const lines = ['# fxidian spike log', '', (final ? 'FINISHED: ' : 'IN PROGRESS: ') + new Date().toISOString(), 'UA: ' + navigator.userAgent, '', '| step | ok | ms | detail |', '|---|---|---|---|'];
    for (const s of this.steps) lines.push('| ' + s.step + ' | ' + (s.ok ? 'yes' : 'NO') + ' | ' + s.ms + ' | ' + s.detail.replace(/\|/g, '/').replace(/\n/g, ' ') + ' |');
    const content = lines.join('\n') + '\n';
    const existing = this.app.vault.getFileByPath(LOG_FILE);
    if (existing) await this.app.vault.modify(existing, content); else await this.app.vault.create(LOG_FILE, content);
    if (!final) return;
    const failed = this.steps.filter((s) => !s.ok).length;
    new Notice('fxidian spike done: ' + failed + ' failed step(s). See ' + LOG_FILE, 8000);
    console.log('[fxidian-spike]', this.steps);
  }
}
