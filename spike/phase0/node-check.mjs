import { createFxEngine, supportsJspi } from 'libfx/node';
const log = (...a) => console.log(...a);
const calls = [];
const tools = [{
  name: 'get_active_note',
  description: 'Returns the path and content of the note the user has open.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  idempotent: true,
  execute: async (_input, ctx) => { calls.push(ctx.executionId); return { path: 'Projects/fxidian.md', content: '# fxidian\nA minimal Obsidian chat plugin using local Ollama.' }; },
}];
const base = {
  provider: { name: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', models: { 'qwen3:8b': { contextWindow: 40960, supportsToolUse: true } } },
  model: 'qwen3:8b',
  instructions: 'You are a note assistant inside Obsidian. Use tools when asked about the open note.',
  tools,
  backend: 'wasm',
};
log('jspi', supportsJspi());
const t0 = Date.now();
const engine = await createFxEngine(base);
log('engine ready ms', Date.now() - t0, 'session', engine.sessionId);
const turn = engine.prompt('Call get_active_note, then summarize the note in one sentence.');
const counts = {};
for await (const ev of turn) { counts[ev.type] = (counts[ev.type] ?? 0) + 1; if (ev.type.startsWith('tool')) log(JSON.stringify(ev)); }
log('counts', counts, 'result', JSON.stringify(await turn.result), 'executionIds', calls);
const bytes = await engine.checkpoint();
log('checkpoint bytes', bytes.length);
await engine.close();
const e2 = await createFxEngine({ ...base, checkpoint: bytes, sessionId: engine.sessionId });
const t2 = e2.prompt('What was the path of the note you read? Reply with the path only.');
let text = '';
for await (const ev of t2) if (ev.type === 'text_delta') text += ev.delta;
log('restored answer', JSON.stringify(text.trim()));
await e2.close();
