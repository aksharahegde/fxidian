# fxidian: Plan

Minimal Obsidian chat plugin. Local Ollama only. Chat with the open note, tweak it, create notes while brainstorming.
Source: `docs/copilot-chat-for-obsidian.pdf`. Out of scope: history sync, encryption, multi-provider, terminal (xterm), durable agents, mobile.

Decisions (2026-12-07): libfx is the engine. Chat history persists as plain Markdown in a vault folder (Copilot-style). Desktop only.

## 1. Corrections to the PDF (verified against `libfx@0.0.18` types)

The PDF is a Gemini transcript; several API calls in it do not exist.

| PDF | Real libfx 0.0.18 |
|---|---|
| `engine.subscribe(cb)` | `const turn = engine.prompt(input, { signal })`, then `for await (const ev of turn)` |
| `engine.setModel()` | none. Switch = `await engine.checkpoint()`, `engine.close()`, `createFxEngine({ model, checkpoint })` |
| `engine.reset()` / `dispose()` | none. `close()` then create a new engine |
| `save()` / `restore()` | `checkpoint()` bytes, or `persistence` option |
| `customProviders: [{ name, baseUrl, models: [] }]` | `provider: { name, baseUrl, models: Record<id, FxCustomProviderModel> }` + required `model` |
| `systemPrompt` | `instructions` (string or string[], max 64 KiB) |
| `HostTool.parameters` | `FxHostTool.inputSchema`; `execute(input, context)` |
| `wasmUrl` | `wasm: FxWasmSource` (URL string, Response, bytes, module) |
| tool events keyed by name | `tool_start` / `tool_end` carry `id`; key pills by `id` (parallel calls of same tool) |
| single `fx.wasm` | package ships `fx-core.wasm` (engine) and `fx-term.wasm` (terminal, not needed) |

Other facts: turn events = `text_delta | reasoning_delta | user_message | tool_start | tool_end`; `turn.cancel()`, `turn.steer()`, `turn.result -> { stopReason, usage }`; `supportsJspi()` exported; one prompt at a time per engine; package is 11 MB, pre-1.0.

## 2. Engine: libfx (decided)

libfx is 0.0.x, so all libfx calls live in one module (`backend/libfx-backend.ts`) behind a `ChatBackend` interface. UI, tools and history never import libfx. Pin the exact version (`"libfx": "0.0.18"`), no caret. Phase 0 still verifies JSPI, wasm loading and Ollama tool calls via `/v1/chat/completions` inside Obsidian before building on it.

```ts
interface ChatBackend {
  send(text: string, ctx: PromptContext, signal: AbortSignal): AsyncIterable<ChatEvent>;
  setModel(id: string): Promise<void>;          // checkpoint -> close -> recreate
  reset(seed?: SessionSeed): Promise<void>;     // close -> recreate, optionally restored
  checkpoint(): Promise<Uint8Array>;            // only when no turn is running
  close(): Promise<void>;
}
type SessionSeed =
  | { kind: 'checkpoint'; bytes: Uint8Array }
  | { kind: 'transcript'; messages: StoredMessage[] };
type ChatEvent =
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string }
  | { type: 'tool_start'; id: string; name: string; input?: unknown }
  | { type: 'tool_end'; id: string; name: string; isError: boolean }
  | { type: 'done'; stopReason: string };
```

## 3. Feature set (MVP)

1. **Chat sidebar** (ItemView, right leaf): model dropdown, New, Stop, textarea (Enter send, Shift+Enter newline).
2. **Active-note context**: header chip shows current note; toggle "include note". Selection, if any, sent as focused context.
3. **Vault tools**
   - `get_active_note` (read, idempotent)
   - `read_note(path)` (read, idempotent)
   - `search_notes(query)` (read; title + `metadataCache` tags/headings, top 10)
   - `edit_note(path?, edits: {find, replace}[])` (write; targeted edits, not full overwrite)
   - `create_note(path, content)` (write; creates parent folders, opens in new leaf)
4. **Write approval**: every write shows a diff modal (Apply / Reject). Setting "auto-apply" off by default. Rejection returns `{ rejected: true }` to the model.
5. **Streaming render**: plain text while streaming, `MarkdownRenderer.render` on turn end (throttled re-render via rAF optional). Clickable `[[wikilinks]]`.
6. **Tool status pills**: running / done / error, keyed by call id.
7. **Reasoning**: collapsible "thinking" block for `reasoning_delta` (qwen3, deepseek-r1), one block per reasoning segment, inline in stream order (reasoning after a tool call gets a new block after the pill). Reasoning is a `UiPart` (`kind: 'reasoning'`), never persisted. Setting "Thinking": Show (default), Hide (reasoning events dropped in the turn runner, applies next message), Off (sends `reasoning_effort: 'none'` in the model `request` for models whose capabilities include `thinking`; Ollama `/v1` ignores `think: false`; applies on next engine build: new chat, opened chat, model switch).
8. **Model discovery**: `/api/tags`, filter embedding models, `/api/show` for context length, tool support (`capabilities` includes `tools`) and thinking support (`thinking`); warn on models without tool support.
9. **Commands**: open chat, "Ask about selection", "Brainstorm new note", new chat.
10. **Settings**: Ollama base URL, default model, temperature, thinking (show / hide / off), num_ctx, instructions override, auto-apply writes, brainstorm folder (default `Brainstorm/`), chat folder (default `fxidian-chats/`), autosave on/off.
11. **Chat history as Markdown** (see section 4a): autosave after each turn, history picker (fuzzy modal) to reopen a chat, delete chat, "Open chat file" to view it as a normal note.

Not in MVP: RAG/embeddings, multi-file batch edits, images, editing a chat file by hand and having edits change the live session (file is reloaded only on open).

## 4. Architecture

```
src/
  main.ts                 Plugin lifecycle, register view/commands/settings (<100 LOC)
  settings.ts             Settings type, zod schema, defaults, SettingTab
  ollama/
    client.ts             /api/tags, /api/show (requestUrl), zod-validated responses
    models.ts             ModelInfo mapping, embedding filter, capability check
  backend/
    types.ts              ChatBackend, ChatEvent, PromptContext
    libfx-backend.ts      createFxEngine wrapper, event mapping, model switch via checkpoint
  tools/
    index.ts              buildTools(app, approver): FxHostTool[]
    read-tools.ts         get_active_note, read_note, search_notes
    write-tools.ts        edit_note, create_note
    schemas.ts            zod input schemas -> JSON Schema (zod-to-json-schema or hand-written)
    paths.ts              normalize + validate vault paths (no .., no .obsidian/, .md only)
  approval/
    approver.ts           Approver interface; auto vs modal
    diff-modal.ts         Modal with line diff (diff lib), Apply/Reject
  ui/
    chat-view.ts          ItemView shell, wiring (<150 LOC)
    composer.ts           textarea, send/stop
    message-list.ts       bubbles, markdown render, wikilink clicks
    tool-pills.ts         pill state by call id
    header.ts             model select, context chip, New
  history/
    format.ts             serialize/parse chat Markdown, zod frontmatter, heading escaping
    store.ts              list/load/save/delete chats, resolve by id, sidecar checkpoints
    history-modal.ts      FuzzySuggestModal of chats (title, date, model)
  context.ts              build PromptContext from active file + selection, token budget trim
styles.css
manifest.json             isDesktopOnly: true
esbuild.config.mjs        copy node_modules/libfx/fx-core.wasm -> fx-core.wasm
```

Data flow: `composer -> ChatController.send -> backend.send(signal) -> ChatEvent stream -> message-list / tool-pills`. Tools call `approver.confirm(diff)` before `vault.process()`.

## 4a. Chat history format

One file per conversation: `<chatFolder>/<YYYY-MM-DD HHmm> <slug-of-title>.md`. Title = first user prompt, trimmed to 60 chars, sanitized for filenames.

```markdown
---
fxidian: chat
id: 01JF3K9Q8N6V2X           # stable id, also the libfx sessionId
title: Tighten intro of project note
model: qwen3:8b
created: 2026-12-07T15:40:12Z
updated: 2026-12-07T15:52:03Z
context: "[[Projects/fxidian]]"
tags: [fxidian-chat]
---

## User · 15:40
Tighten the intro paragraph.

## Assistant · qwen3:8b · 15:40
> [!tool]- edit_note Projects/fxidian.md (applied)

Rewrote the intro to two sentences...
```

- Human-readable, searchable, linkable. Tool calls stored as collapsed callouts (name, path, outcome), not raw JSON. Reasoning not stored.
- Assistant headings carry the model: `## Assistant · <model> · HH:mm`. Parser also accepts legacy `## Assistant · HH:mm` (model taken from frontmatter). Frontmatter `model` = last model used.
- An attached selection is stored at the top of the user message as a `> [!quote] Selection from [[note]]` callout, so it survives a transcript seed.
- Parser: split on `## User · ` / `## Assistant · ` headings at line start; message bodies that contain such headings are escaped on write (prefix with zero-width-safe `\`) so round-trip is lossless. Zod schema on frontmatter; malformed file -> listed as "unreadable", never crashes the picker.
- Writes: `vault.process` on the chat file after each `turn.result` resolves; create on first turn only (no empty files). Failed turns are not written; stopped turns are written with their partial text.
- **Restoring the model's memory**, in order:
  1. Checkpoint sidecar `<pluginDir>/checkpoints/<id>.bin` (written with the Markdown, via `adapter.writeBinary`). Used when present and libfx accepts it.
  2. On `FxJournalVersionError`, missing or stale sidecar (chat file `updated` newer than sidecar mtime, i.e. edited by hand): seed from transcript. Prior messages are rendered into `instructions` as "Previous conversation", trimmed oldest-first to fit 64 KiB and 40% of the effective context window.
- Sidecars are a cache: deleting them loses nothing visible. Prune sidecars whose chat file no longer exists on load. Delete chat removes both.
- Chat folder is excluded from `search_notes` and is write-protected for the vault tools (model cannot edit chat logs).

## 5. Edge cases and safety

- **Ollama CORS**: Electron origin `app://obsidian.md`. Streaming needs `fetch`, which needs `OLLAMA_ORIGINS=app://obsidian.md`. Pass libfx a custom `fetch` option; detect CORS failure and show a Notice with the exact env var. `requestUrl` only for non-streaming metadata calls.
- **JSPI missing**: `supportsJspi()` false -> Notice ("update Obsidian"), plugin stays disabled. No fallback backend.
- **Wasm load**: `wasm: app.vault.adapter.getResourcePath(normalizePath(\`\${manifest.dir}/fx-core.wasm\`))`; verify `instantiateStreaming` works over `app://`, else fetch bytes via `adapter.readBinary`.
- **Edits**: use `vault.process(file, fn)` (atomic read-modify-write). `edit_note` fails if any `find` string is missing or ambiguous; returns error to model rather than guessing.
- **Path safety**: reject absolute paths, `..`, `.obsidian/`, chat folder, non-`.md`; `create_note` refuses existing files.
- **History**: chat file renamed/moved -> resolve by frontmatter `id` via `metadataCache`, not path. Chat file deleted while open -> next autosave recreates it. Two Obsidian windows -> last write wins (acceptable, documented).
- **Active file drift**: capture active file path at send time; tools default to that path, not whatever is active when the tool runs.
- **Concurrency**: one turn at a time; Stop -> `AbortController.abort()` -> `turn.cancel()`. Model switch/New disabled while generating.
- **Large notes**: trim the note to 40% of the effective context window (`numCtx` or min(model context, 8192), never more than the `context_length` Ollama reports in `/api/ps` for the loaded model); the resume transcript gets another 40%, so note plus history stay under 80%. Attach the active note once, then send only a diff when it was edited (whole note again if the diff is not clearly smaller, the path changed, or libfx compacted it out of the outgoing request); tell model to use `read_note` for more.
- **Small models**: tool-calling flaky on <7B. Show capability warning; keep tool count small (5).
- **Unload**: abort turn, `engine.close()`, detach views.
- **Undo**: Obsidian editor history + File Recovery core plugin cover bad writes; diff modal is the primary guard.

## 6. Phases

| Phase | Deliverable | Exit criteria |
|---|---|---|
| 0. Spike (0.5 day) | Bare plugin: load libfx/browser, `createFxEngine` with Ollama custom provider, one tool, log events, `checkpoint()` then restore | Streams text + one tool call inside Obsidian desktop; checkpoint round-trips |
| 1. Scaffold | TS strict, esbuild, eslint, vitest, manifest, settings + zod | `npm run build` emits main.js, manifest.json, styles.css, fx-core.wasm |
| 2. Ollama client + models | tags/show, filtering, capability check | Unit tests on mocked responses |
| 3. Backend | `ChatBackend` libfx impl with cancel, model switch, reset, seed from checkpoint or transcript | Unit tests with fake engine; manual stream test |
| 4. Tools + approval | 5 tools, path guard, diff modal, `vault.process` | Unit tests: path guard, edit apply/ambiguity, create collisions |
| 5. Chat UI | view, composer, list, pills, reasoning, markdown, wikilinks | Manual: ask about note, edit with approve/reject, create brainstorm note |
| 5b. History | format, store, sidecars, history modal, autosave | Unit tests: round-trip parse/serialize (incl. tricky bodies), seed fallback order, prune; manual: reopen chat after restart, model remembers |
| 6. Commands + polish | selection command, brainstorm command, error Notices, styles | Lint/typecheck/test green; manual test checklist |
| 7. Release | README, BRAT-installable GitHub release | Fresh vault install works |

## 7. Testing

- vitest with an `obsidian` module mock for tools, path guard, context builder, event mapping, Ollama client, history format/store.
- Fake `ChatBackend` for UI controller tests.
- Manual checklist in Obsidian desktop: qwen3:8b and llama3.1:8b; no-tools model warning; Ollama down; CORS unset; Stop mid-tool; switch model mid-chat keeps history; restart Obsidian and resume chat; hand-edit chat file then resume (transcript seed); delete sidecar then resume.

## 8. Resolved

- Engine: libfx 0.0.18 (pinned). Phase 0 spike passed in Obsidian 1.15.1: `docs/spikes/2026-12-07-phase0.md`.
- History: Markdown files in `fxidian-chats/`, tool calls kept as collapsed callouts.
- Platform: desktop only.
- UI: `docs/superpowers/specs/2026-12-07-ui-design.md` (plain DOM, theme variables only, flat message blocks, resume last chat on startup).
