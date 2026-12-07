# fxidian Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build everything the chat UI plan consumes: project scaffold, settings schema, Ollama client, vault tools with path guard, prompt context, chat history format and store, and the libfx-backed `ChatBackend`.

**Architecture:** One Obsidian desktop plugin. Only `src/backend/libfx-backend.ts` imports libfx, behind the `ChatBackend` interface. Tools, history, and Ollama metadata are plain TypeScript modules with zod-validated boundaries and dependency injection, so each is unit-tested with an `obsidian` module mock.

**Tech Stack:** TypeScript strict, esbuild (CJS bundle), eslint + typescript-eslint, vitest, zod 4 (`z.toJSONSchema`), `libfx@0.0.18` (exact), `yaml` (tests only, backs the `parseYaml`/`stringifyYaml` mock).

**Spec:** `docs/PLAN.md` (scope, architecture, history format, edge cases), `docs/spikes/2026-12-07-phase0.md` (verified libfx facts), `docs/superpowers/specs/2026-12-07-ui-design.md` section 18 (history and approval decisions). The consumer is `docs/superpowers/plans/2026-12-07-chat-ui.md`; its "Prerequisites" block must match what this plan produces.

## Global Constraints

- `"libfx": "0.0.18"` exactly, no caret. Only `src/backend/libfx-backend.ts` imports `libfx`.
- `manifest.json`: `"id": "fxidian"`, `"isDesktopOnly": true`, `"minAppVersion": "1.5.0"`.
- esbuild: `format: 'cjs'`, `platform: 'browser'`, `conditions: ['browser']`, `external: ['obsidian', 'electron', ...builtin modules]`; copies `node_modules/libfx/fx-core.wasm` to the output. Always pass `wasm` explicitly (libfx's default uses `import.meta.url`, which is empty in CJS).
- Wasm URL: `app.vault.adapter.getResourcePath(normalizePath(manifest.dir + '/fx-core.wasm'))`. No byte-loading fallback.
- Ollama streaming uses `fetch` passed to libfx as `fetch`; metadata calls (`/api/tags`, `/api/show`) use `requestUrl`. Every Ollama response is parsed with zod.
- Custom provider: `{ name: 'ollama', baseUrl: <ollamaBaseUrl> + '/v1', models: { [id]: { contextWindow, supportsToolUse } } }` plus `model: id`.
- `instructions` total ≤ 64 KiB UTF-8. One prompt at a time per engine.
- Tool count: exactly 5 (`get_active_note`, `read_note`, `search_notes`, `edit_note`, `create_note`).
- Path guard rejects: empty, absolute (`/`, `\`, drive letter), any `..` segment, `.obsidian/` prefix, the chat folder, non-`.md`.
- Chat folder is excluded from search and from every tool read and write.
- TS strict, no `any` (libfx's `FxHostTool<Input = any>` is always given an explicit type argument). Files under 150 LOC. No em-dash (U+2014) in strings or comments.

## Review Focus

1. Chat message body containing a line `## User · x` or `\## Assistant · y`: round-trips byte-identical (test in Task 6).
2. `edit_note` where the note changed between diff and apply (user typed during the modal): the edit fails with a conflict error, not a silent overwrite (test in Task 5).
3. Chat file renamed or moved by the user: store still finds it by frontmatter `id` (test in Task 8).
4. Checkpoint from a different libfx version or model (`FxJournalVersionError` or `checkpoint.mismatch`): backend falls back to the transcript seed instead of failing (test in Task 9).
5. Ollama returns an unexpected JSON shape (missing `capabilities`, extra fields, wrong types): client ignores extras, falls back to `/api/show` for missing fields, and throws a typed error for wrong types instead of crashing (test in Task 2).

---

### Task 1: Scaffold, settings schema, obsidian mock

**Files:**
- Create: `package.json`, `tsconfig.json`, `esbuild.config.mjs`, `eslint.config.mjs`, `vitest.config.ts`, `manifest.json`, `versions.json`, `styles.css` (empty), `src/main.ts`, `src/settings.ts`, `tests/mocks/obsidian.ts`, `tests/settings.test.ts`
- Modify: `.gitignore` (add `node_modules/`, `main.js`, `fx-core.wasm`, `coverage/`), `CLAUDE.md` (Status and Commands sections)

**Interfaces:**
- Produces: npm scripts `build` (`tsc --noEmit && node esbuild.config.mjs production`), `dev` (watch), `typecheck` (`tsc --noEmit`), `lint` (`eslint .`), `test` (`vitest run`).
- Produces: `vitest.config.ts` with `resolve.alias: { obsidian: 'tests/mocks/obsidian.ts' }`, default environment `node`.
- Produces (`src/settings.ts`):

```ts
export const SettingsSchema = z.object({
  ollamaBaseUrl: z.string().url().default('http://127.0.0.1:11434'),
  defaultModel: z.string().default(''),
  temperature: z.number().min(0).max(2).default(0.7),
  numCtx: z.number().int().positive().nullable().default(null),
  instructionsOverride: z.string().default(''),
  autoApply: z.boolean().default(false),
  brainstormFolder: z.string().default('Brainstorm'),
  chatFolder: z.string().default('fxidian-chats'),
  autosave: z.boolean().default(true),
  lastChatId: z.string().nullable().default(null),
});
export type FxidianSettings = z.infer<typeof SettingsSchema>;
export function parseSettings(raw: unknown): FxidianSettings; // invalid fields fall back to defaults field by field
```

- Produces (`tests/mocks/obsidian.ts`): `Plugin`, `Notice` (records into exported `noticeLog`), `normalizePath` (collapse slashes, strip leading/trailing `/`), `requestUrl` (a `vi.fn` the tests program), `TFile`/`TFolder` classes, `parseYaml`/`stringifyYaml` backed by the `yaml` package, and an in-memory `FakeVault` + `FakeMetadataCache` + `FakeAdapter` exposed through `createFakeApp(files: Record<string, string>): App` (supports `getAbstractFileByPath`, `getFileByPath`, `getMarkdownFiles`, `cachedRead`, `read`, `create`, `createFolder`, `process`, `modify`, `adapter.exists/read/write/readBinary/writeBinary/stat/list/remove/mkdir`, `metadataCache.getFileCache` returning `frontmatter`, `headings`, `tags` parsed from the file text, `fileManager.trashFile`, `workspace.getActiveFile`, `workspace.getLeaf().openFile`). The UI plan's Task 1 extends this file.
- `src/main.ts`: `class FxidianPlugin extends Plugin` with `settings: FxidianSettings`, `loadSettings()` (`parseSettings(await this.loadData())`), `saveSettings()`. No views or commands yet (UI plan Task 14).

- [ ] **Step 1: Install.** `npm init -y`, then `npm i -E libfx@0.0.18 zod` and `npm i -D obsidian typescript esbuild eslint typescript-eslint @eslint/js vitest jsdom yaml @types/node builtin-modules`. Set `"type": "module"` only if `esbuild.config.mjs` needs it (it is `.mjs`, so leave `package.json` without `type`).
- [ ] **Step 2: Write failing tests** in `tests/settings.test.ts`: `parseSettings(undefined)` equals all defaults; `parseSettings({ temperature: 5, chatFolder: 'x' })` keeps `chatFolder: 'x'` and resets `temperature` to `0.7`; `parseSettings({ ollamaBaseUrl: 'nope' })` gives the default URL.
- [ ] **Step 3: Run** `npx vitest run tests/settings.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement** configs, mock, settings, minimal `main.ts`. `tsconfig`: `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `target ES2022`, `moduleResolution Bundler`, `lib ["ES2022","DOM"]`, `include ["src","tests"]`. eslint: typescript-eslint `strictTypeChecked` with `no-explicit-any: error` and `no-restricted-imports` banning `libfx` everywhere except `src/backend/libfx-backend.ts`.
- [ ] **Step 5: Verify** `npm test && npm run lint && npm run build && ls main.js manifest.json styles.css fx-core.wasm`. Expected: tests pass, lint clean, four files listed.
- [ ] **Step 6: Update CLAUDE.md** Status ("Phase 1 scaffold done") and Commands (the five npm scripts).
- [ ] **Step 7: Commit** `chore: scaffold plugin build, lint, test, and settings schema`

### Task 2: Ollama client and model info

**Files:**
- Create: `src/ollama/schemas.ts`, `src/ollama/client.ts`, `src/ollama/models.ts`, `src/ollama/errors.ts`
- Test: `tests/ollama/client.test.ts`, `tests/ollama/models.test.ts`

**Interfaces:**
- Produces: `class OllamaUnreachableError extends Error`, `class OllamaCorsError extends Error`, `class OllamaResponseError extends Error` (zod failure; message lists the first issue path).
- Produces: `interface ModelInfo { name: string; contextLength: number | null; supportsTools: boolean }`.
- Produces: `class OllamaClient { constructor(baseUrl: () => string, request?: typeof requestUrl); listModels(): Promise<ModelInfo[]> }`.
- Rules (from spike): `/api/tags` entries may carry `capabilities: string[]` and `details.context_length: number`. Drop models whose capabilities include `embedding` or lack `completion`. If an entry lacks `capabilities`, call `POST /api/show { model }` and read `capabilities` and `model_info["<arch>.context_length"]` (any key ending `.context_length`). Schemas use `.passthrough()`-free objects with optional fields (unknown keys ignored). Network failure (`requestUrl` throws) → `OllamaUnreachableError`. Sort by name.

- [ ] **Step 1: Write failing tests** with `requestUrl` mocked:
  - the spike's real `/api/tags` payload (granite4.1:3b, qwen3:8b, mxbai-embed-large) → `[{ name: 'granite4.1:3b', contextLength: 131072, supportsTools: true }, { name: 'qwen3:8b', contextLength: 40960, supportsTools: true }]`, no `/api/show` call.
  - entry without `capabilities` → one `/api/show` call; `{ capabilities: ['completion'], model_info: { 'llama.context_length': 8192 } }` → `{ supportsTools: false, contextLength: 8192 }`.
  - Review Focus 5: extra unknown fields are ignored; `models: 'x'` throws `OllamaResponseError`; `requestUrl` rejecting throws `OllamaUnreachableError`.
- [ ] **Step 2: Run** `npx vitest run tests/ollama`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add zod-validated Ollama model discovery`

### Task 3: Tool names, path guard, schemas

**Files:**
- Create: `src/tools/names.ts`, `src/tools/paths.ts`, `src/tools/schemas.ts`
- Test: `tests/tools/paths.test.ts`, `tests/tools/schemas.test.ts`

**Interfaces:**
- Produces: `export const TOOL_NAMES = ['get_active_note', 'read_note', 'search_notes', 'edit_note', 'create_note'] as const; export type ToolName = typeof TOOL_NAMES[number];`
- Produces: `type PathResult = { ok: true; path: string } | { ok: false; error: string }`; `function checkNotePath(raw: string, chatFolder: string): PathResult` (normalizes `\` to `/`, trims, strips a leading `./`, then applies the guard); `function isInFolder(path: string, folder: string): boolean` (case-insensitive, folder boundary aware: `fxidian-chats-old/a.md` is not inside `fxidian-chats`).
- Error copy: `Path must not be empty.`, `Use a vault-relative path.`, `Path must not contain "..".`, `The .obsidian folder is off limits.`, `Chat history files are off limits.`, `Only .md notes are supported.`
- Produces (`schemas.ts`): zod schemas `ReadNoteInput = { path: string }`, `SearchNotesInput = { query: string (1..200) }`, `EditNoteInput = { path?: string; edits: { find: string (min 1); replace: string }[] (1..20) }`, `CreateNoteInput = { path: string; content: string }`, `GetActiveNoteInput = {}`; and `toInputSchema(schema): FxJsonSchema-compatible object` via `z.toJSONSchema(schema, { target: 'draft-7' })` with `$schema` removed.

- [ ] **Step 1: Write failing tests:** each rejection case with its exact error (`''`, `/a.md`, `C:\a.md`, `a/../b.md`, `.obsidian/x.md`, `fxidian-chats/c.md`, `FXIDIAN-CHATS/c.md`, `a.txt`); accepted `./Projects\\a.md` → `Projects/a.md`; `isInFolder('fxidian-chats-old/a.md', 'fxidian-chats')` is false; `toInputSchema(EditNoteInput)` has `type: 'object'`, `required: ['edits']` and no `$schema` key.
- [ ] **Step 2: Run** `npx vitest run tests/tools`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add vault path guard and tool input schemas`

### Task 4: Prompt context and read tools

**Files:**
- Create: `src/backend/types.ts` (types only, no libfx import), `src/context.ts`, `src/tools/read-tools.ts`, `src/tools/turn.ts`
- Test: `tests/context.test.ts`, `tests/tools/read-tools.test.ts`

**Interfaces:**
- Produces (`src/backend/types.ts`):

```ts
export interface SelectionAttachment { notePath: string; text: string }
export interface PromptContext { activePath: string | null; includeNote: boolean; selection?: SelectionAttachment }
export type ChatEvent =
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string }
  | { type: 'tool_start'; id: string; name: string; input?: unknown }
  | { type: 'tool_end'; id: string; name: string; isError: boolean }
  | { type: 'done'; stopReason: string };
export type SessionSeed =
  | { kind: 'checkpoint'; bytes: Uint8Array; fallback: StoredMessage[] }
  | { kind: 'transcript'; messages: StoredMessage[] };
export interface ChatBackend {
  send(text: string, ctx: PromptContext, signal: AbortSignal): AsyncIterable<ChatEvent>;
  setModel(id: string): Promise<void>;
  reset(seed?: SessionSeed): Promise<void>;
  checkpoint(): Promise<Uint8Array>;
  close(): Promise<void>;
}
```

  (`StoredMessage` is imported type-only from `src/history/types.ts`; create that file now (Task 6 extends it) with the `StoredTool`/`StoredMessage`/`StoredChat`/`ChatSummary` interfaces exactly as listed in the UI plan's Prerequisites block, importing `SelectionAttachment` from here and `ToolName` from Task 3.)
- Produces (`src/tools/turn.ts`): `interface TurnInfo { activePath: string | null }` and `class TurnRef { current: TurnInfo | null }`. The backend sets `current` at send start and clears it at turn end; tools read it for the default path (active-file drift rule).
- Produces (`src/context.ts`): `function buildPrompt(args: { text: string; ctx: PromptContext; noteContent: string | null; contextTokens: number }): string`. Format: if `includeNote` and content exists, a block `Active note: <path>\n\n<content>` trimmed to `floor(contextTokens * 0.6 * 4)` characters with the line `[Note truncated. Use read_note for the rest.]` appended when cut; then, if `selection`, `Selected text from <notePath>:\n> <quoted lines>`; then `User: <text>`, blocks separated by a blank line. `function resolvePrompt(app: App, text: string, ctx: PromptContext, contextTokens: number): Promise<string>` reads the note with `cachedRead` (missing file → `noteContent: null`).
- Produces (`src/tools/read-tools.ts`): `function readTools(deps: ToolDeps): FxHostToolLike[]` for `get_active_note`, `read_note`, `search_notes`, where:

```ts
export interface FxHostToolLike<I = unknown> { name: ToolName; description: string; inputSchema: Record<string, unknown>; idempotent?: boolean; writes?: boolean; execute(input: I, context: { signal: AbortSignal; executionId: string }): Promise<unknown> }
export interface ToolDeps { app: App; approver: Approver; settings: () => FxidianSettings; turn: TurnRef }
```

  (`Approver` comes from Task 5; define the interface file first if implementing Task 4 alone.) Read results: `{ path, content }` with content capped at 20 000 characters plus `truncated: true` when cut. `get_active_note` uses `turn.current.activePath`, else `{ path: null, content: '' }`. `search_notes` scores basename contains query (3), heading contains (2), tag equals or contains (2), case-insensitive, excludes the chat folder, returns top 10 `{ path, score, headings: string[] (max 3) }` sorted by score then path. All tools validate input with their zod schema and return `{ error: string }` on invalid input or guard failure instead of throwing.

- [ ] **Step 1: Write failing tests:**
  - `buildPrompt` with `includeNote: false` returns only `User: hi`; with a 10 000-char note and `contextTokens: 1000` the note block is cut to 2400 chars plus the truncation line; selection lines are each prefixed `> `.
  - `get_active_note` returns the `turn.current.activePath` note even when `workspace.getActiveFile()` returns another file.
  - `read_note('fxidian-chats/x.md')` returns `{ error: 'Chat history files are off limits.' }`; a 30 000-char note returns 20 000 chars and `truncated: true`.
  - `search_notes('road')` over `Roadmap.md` (title), `A.md` (heading "Road ahead"), `B.md` (tag `#road`), `fxidian-chats/road.md` → paths `['Roadmap.md', 'A.md', 'B.md']`.
- [ ] **Step 2: Run** `npx vitest run tests/context.test.ts tests/tools/read-tools.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add prompt context builder and read tools`

### Task 5: Approver interface and write tools

**Files:**
- Create: `src/approval/approver.ts`, `src/tools/write-tools.ts`, `src/tools/edits.ts`, `src/tools/index.ts`
- Test: `tests/tools/edits.test.ts`, `tests/tools/write-tools.test.ts`, `tests/tools/index.test.ts`

**Interfaces:**
- Produces (`approver.ts`): `ApprovalRequest`, `ApprovalDecision`, `Approver` exactly as in the UI plan Prerequisites; `class AutoApprover implements Approver` (always approves, for tests and auto-apply). The modal approver comes in the UI plan.
- Produces (`edits.ts`): `type EditResult = { ok: true; after: string } | { ok: false; error: string }`; `function applyEdits(before: string, edits: { find: string; replace: string }[]): EditResult`. Edits apply in order, each against the text produced by the previous one. Zero matches → `Edit N: text not found.` More than one → `Edit N: text matches M places; include more surrounding text.` (N is 1-based.)
- Produces (`write-tools.ts`): `edit_note` (`writes: true`): resolves `path ?? turn.current.activePath`, guard, `applyEdits` on `read(file)`, then `approver.confirm({ tool: 'edit_note', path, before, after, callId: context.executionId })`. Approved → `vault.process(file, cur => cur === before ? after : throw new Error('conflict'))`; a conflict returns `{ error: 'The note changed while waiting for approval. Read it again and retry.' }`. Rejected → `{ rejected: true }`. Success → `{ ok: true, path }`.
  `create_note` (`writes: true`): a path without `/` is placed in `brainstormFolder`; guard; existing file → `{ error: 'A note already exists at <path>.' }`; confirm with `before: ''`; approved → create missing parent folders, `vault.create`, open with `workspace.getLeaf('tab').openFile(file)`; returns `{ ok: true, path }`.
- Produces (`index.ts`): `function buildTools(deps: ToolDeps): FxHostToolLike[]` returning the 5 tools in `TOOL_NAMES` order.

- [ ] **Step 1: Write failing tests:**
  - `applyEdits('a b a', [{ find: 'a', replace: 'x' }])` → error `Edit 1: text matches 2 places; include more surrounding text.`; `[{ find: 'b', replace: 'c' }, { find: 'c', replace: 'd' }]` on `'b'` → `'d'`; missing → `Edit 1: text not found.`
  - `edit_note` with a rejecting fake approver returns `{ rejected: true }` and leaves the file unchanged; the approver receives `callId === context.executionId`.
  - Review Focus 2: the approver modifies the file before resolving approved → result is the conflict error and the file keeps the user's version.
  - `edit_note` without `path` edits `turn.current.activePath`.
  - `create_note({ path: 'Idea.md' })` creates `Brainstorm/Idea.md` (folder created); a second call returns the exists error; `create_note({ path: 'fxidian-chats/a.md' })` returns the guard error.
  - `buildTools` returns 5 tools named per `TOOL_NAMES`; every `inputSchema.type === 'object'`.
- [ ] **Step 2: Run** `npx vitest run tests/tools`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add write tools with approval and conflict detection`

### Task 6: Chat history format

**Files:**
- Create: `src/history/format.ts`, `src/history/escape.ts`, `src/history/frontmatter.ts`
- Modify: `src/history/types.ts` (created in Task 4)
- Test: `tests/history/format.test.ts`

**Interfaces:**
- Produces: `function serializeChat(chat: StoredChat): string` and `function parseChat(text: string): { ok: true; chat: StoredChat } | { ok: false; error: string }`.
- Format (PLAN 4a as updated): frontmatter `fxidian: chat`, `id`, `title`, `model`, `created`, `updated` (ISO UTC), `context` (`"[[path-without-.md]]"` or `null`), `tags: [fxidian-chat]`, validated by a zod schema in `frontmatter.ts`. Headings `## User · HH:mm` and `## Assistant · <model> · HH:mm` (local time). Parser also accepts legacy `## Assistant · HH:mm` (model = frontmatter `model`). Message date = `created` date plus `HH:mm`, rolling to the next day whenever a time is earlier than the previous message's.
- User body: optional selection callout first: `> [!quote] Selection from [[<notePath without .md>]]` then one `> <line>` per selection line, then a blank line, then the text.
- Assistant body: tool callouts first, in order, each `> [!tool]- <name> <target> (<outcome>)` followed by `> id: <callId>` (target omitted when absent), blank line, then the text. Reasoning is never stored.
- Escaping (`escape.ts`): `escapeBody(s)` prefixes one `\` to every line matching `/^\\*## (User|Assistant) · /`; `unescapeBody(s)` removes one `\` from every line matching `/^\\+## (User|Assistant) · /`.

- [ ] **Step 1: Write failing tests:**
  - round-trip of a chat with two users, two assistants (one with two tool callouts and a different model), a selection, and Unicode text: `parseChat(serializeChat(c))` deep-equals `c` (dates compared to the minute).
  - Review Focus 1: bodies containing `## User · 12:00`, `\## Assistant · m · 1:00`, and `\\## User · x` round-trip byte-identical, and the parser yields exactly the original message count.
  - legacy heading `## Assistant · 15:40` parses with the frontmatter model.
  - messages at 23:50 then 00:10 get consecutive dates.
  - missing `id` or `fxidian: note` → `{ ok: false }` with an error naming the field; a body with no headings → zero messages, `ok: true`.
- [ ] **Step 2: Run** `npx vitest run tests/history/format.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** with `parseYaml`/`stringifyYaml` from `obsidian`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add lossless chat history Markdown format`

### Task 7: Transcript seed renderer

**Files:**
- Create: `src/history/seed.ts`
- Test: `tests/history/seed.test.ts`

**Interfaces:**
- Produces: `function renderTranscript(messages: StoredMessage[], limits: { maxBytes: number; maxTokens: number }): string`. Output: `Previous conversation (most recent last):` then each message as `User: <text>` / `Assistant: <text>` (selection rendered as `User (selection from <path>): ...` lines; tool callouts as `[tool <name> <target>: <outcome>]`), separated by blank lines. Drops whole messages oldest first until UTF-8 bytes ≤ `maxBytes` and `ceil(chars / 4)` ≤ `maxTokens`; if any were dropped, the header line is followed by `(Earlier messages omitted.)`.
- Produces: `function seedLimits(contextTokens: number | null, otherInstructionsBytes: number): { maxBytes: number; maxTokens: number }` = `{ maxBytes: 65536 - otherInstructionsBytes - 256, maxTokens: floor((contextTokens ?? 8192) * 0.5) }`.

- [ ] **Step 1: Write failing tests:** 3 short messages render in order with the header and no omission line; 200 messages of 1 KB with `maxBytes: 20000` keep the newest ones, output ≤ 20000 bytes, include the omission line, and the last message is the newest; `maxTokens: 100` caps at ≤ 400 chars of message text; multi-byte text is measured in bytes (`'é'.repeat(10)` counts 20).
- [ ] **Step 2: Run** `npx vitest run tests/history/seed.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add transcript seed renderer with size limits`

### Task 8: Chat store and checkpoint sidecars

**Files:**
- Create: `src/history/store.ts`, `src/history/sidecars.ts`, `src/history/filenames.ts`
- Test: `tests/history/store.test.ts`, `tests/history/filenames.test.ts`

**Interfaces:**
- Produces: `class VaultChatStore implements ChatStore` (interface exactly as in the UI plan Prerequisites) with `constructor(app: App, settings: () => FxidianSettings, pluginDir: string)` and extra `pruneOrphans(): Promise<number>`.
- Produces (`filenames.ts`): `function chatFileName(created: Date, title: string): string` → `YYYY-MM-DD HHmm <title>.md` (local time), title = first 60 chars, characters `\ / : * ? " < > | # ^ [ ]` removed, whitespace collapsed, empty → `Chat`; `function chatTitle(firstPrompt: string): string` (first line, trimmed, 60 chars).
- Behavior:
  - `list()`: every Markdown file whose frontmatter has `fxidian: chat` (via `metadataCache`; the chat folder is scanned first, but files moved elsewhere still count). Unparseable files are returned with `readable: false` and `title` = basename. Sorted by `updated` descending.
  - Resolve by id: frontmatter `id` match through `metadataCache`; never by path.
  - `save(chat)`: if no file has that id, create `<chatFolder>/<chatFileName>` (folder created if missing; on name collision append `-2`, `-3`); else `vault.process` the existing file with `serializeChat`.
  - `remove(id)`: `fileManager.trashFile` plus delete the sidecar.
  - Sidecars at `<pluginDir>/checkpoints/<id>.bin` through `adapter.writeBinary/readBinary/stat/remove`.
  - `seedFor(id)`: sidecar exists and its `mtime >= chat.updated` → `{ kind: 'checkpoint', bytes, fallback: chat.messages }`; else `{ kind: 'transcript', messages: chat.messages }`.
  - `pruneOrphans()`: deletes sidecars whose id has no chat file; returns the count.

- [ ] **Step 1: Write failing tests** (fake app):
  - save then load round-trips; second save updates the same file (one file in the folder).
  - Review Focus 3: after renaming the file to `Archive/old.md`, `load(id)` and `save` still target it.
  - `list()` includes a broken file with `readable: false` and does not throw.
  - `seedFor`: fresh sidecar → checkpoint with fallback; sidecar older than `updated` → transcript; no sidecar → transcript.
  - `pruneOrphans` removes only sidecars without chats.
  - `chatFileName(new Date(2026, 11, 7, 15, 40), 'Fix: [[a]]/b?')` → `2026-12-07 1540 Fix ab.md`.
- [ ] **Step 2: Run** `npx vitest run tests/history`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add vault chat store with checkpoint sidecars`

### Task 9: libfx backend

**Files:**
- Create: `src/backend/libfx-backend.ts`, `src/backend/event-map.ts`
- Test: `tests/backend/libfx-backend.test.ts`, `tests/backend/event-map.test.ts`

**Interfaces:**
- Consumes: `ChatBackend`, `PromptContext`, `SessionSeed` (Task 4), `buildTools` (Task 5), `resolvePrompt` (Task 4), `renderTranscript`/`seedLimits` (Task 7), `TurnRef`.
- Produces: `export { supportsJspi } from 'libfx'` (the only way other modules reach it).
- Produces (`event-map.ts`, no libfx import; operates on a structural copy of the event type): `function mapTurnEvent(ev: TurnEventLike): ChatEvent | null` (`text_delta` → `text`, `reasoning_delta` → `reasoning`, `tool_start` → `tool_start` with `input ?? inputPreview`, `tool_end` → `tool_end`, `user_message` → `null`).
- Produces:

```ts
export interface BackendDeps {
  wasmUrl: string;
  settings: () => FxidianSettings;
  baseInstructions: () => string;              // settings.instructionsOverride || built-in default
  tools: () => FxHostToolLike[];
  turn: TurnRef;
  resolvePrompt: (text: string, ctx: PromptContext, contextTokens: number) => Promise<string>;
  modelInfo: (id: string) => ModelInfo | undefined;
  createEngine?: (opts: FxBrowserEngineOptions) => Promise<FxEngine>;   // defaults to libfx createFxEngine; tests inject a fake
}
export class LibfxBackend implements ChatBackend { constructor(deps: BackendDeps) }
```

- Behavior:
  - Engine created lazily on first `send`/`setModel`/`reset`, with options built as one object literal (spike finding): `provider` (Global Constraints, `models[id] = { contextWindow: info.contextLength ?? 8192, supportsToolUse: info.supportsTools, request: { temperature } }`), `model`, `instructions`, `tools` (each wrapped as `FxHostTool<unknown>`), `fetch: (i, init) => window.fetch(i, init)`, `wasm: wasmUrl`, `sessionId`, `checkpoint` when restoring.
  - `send`: throws `Error('busy')` if a turn runs; sets `turn.current = { activePath: ctx.activePath }`; `engine.prompt(await resolvePrompt(...), { signal })`; yields mapped events, then `{ type: 'done', stopReason }` from `turn.result`; clears `turn.current` in `finally`. A `TypeError` from fetch during the turn is rethrown as `OllamaCorsError` when the message mentions `Failed to fetch` or the event `transport.error` reports it.
  - `setModel(id)`: if an engine exists, `bytes = await checkpoint()`, `close()`, recreate with `model: id` and `checkpoint: bytes`; else just record `id`.
  - `reset(seed?)`: close any engine; none → fresh engine with a new `sessionId`; `checkpoint` seed → create with `checkpoint`; if creation throws `FxJournalVersionError` or `onEvent` reports `checkpoint.mismatch` with `libfxVersion` or `toolSchemaHash` in `changed`, close and fall back to `transcript` with `seed.fallback`; `transcript` seed → fresh engine whose `instructions` = `[baseInstructions(), renderTranscript(messages, seedLimits(...))]`.
  - `checkpoint()`: throws `Error('busy')` during a turn. `close()`: aborts any running turn, closes the engine.
  - Temperature goes in the provider model `request`. `numCtx` only lowers `contextWindow` for trimming; Ollama's OpenAI endpoint ignores `num_ctx` (document in the settings description: set `OLLAMA_CONTEXT_LENGTH` on the Ollama side).

- [ ] **Step 1: Write failing tests** with an injected fake `createEngine` (records options, scripted turn events, configurable `checkpoint` bytes, can throw on create):
  - `send` maps a scripted `reasoning_delta, tool_start, tool_end, text_delta` sequence and ends with `done` `end_turn`; `turn.current.activePath` is set during the turn and `null` after.
  - a second `send` while the first iterates rejects with `busy`.
  - `setModel('b')` after a turn: fake receives `close`, then a create call with `model: 'b'` and the previous checkpoint bytes.
  - Review Focus 4: `reset({ kind: 'checkpoint', bytes, fallback })` where create throws an error named `FxJournalVersionError` → a second create without `checkpoint` whose `instructions[1]` starts with `Previous conversation`.
  - `reset({ kind: 'transcript', messages })` joins instructions with the transcript; total stays ≤ 65536 bytes for 500 long messages.
  - options literal has `provider.baseUrl === 'http://127.0.0.1:11434/v1'`, `wasm === deps.wasmUrl`, `fetch` defined.
  - `mapTurnEvent` for a truncated `tool_start` uses `inputPreview`.
- [ ] **Step 2: Run** `npx vitest run tests/backend`. Expected: FAIL.
- [ ] **Step 3: Implement.** Keep `libfx-backend.ts` under 150 LOC by putting option building in a private `engineOptions()` and mapping in `event-map.ts`.
- [ ] **Step 4: Run** `npm run lint && npm run typecheck && npm test && npm run build`. Expected: all green; `eslint` reports no `libfx` import outside `src/backend/libfx-backend.ts`.
- [ ] **Step 5: Commit** `feat: add libfx chat backend with model switch and seed fallback`

### Task 10: Align the UI plan prerequisites

**Files:**
- Modify: `docs/superpowers/plans/2026-12-07-chat-ui.md` (Prerequisites block only), `CLAUDE.md` (Status line)

- [ ] **Step 1:** Compare the UI plan's Prerequisites block against the exported names and signatures from Tasks 1 to 9 (`grep -rn "^export" src`). Fix the block where they differ. No code changes.
- [ ] **Step 2:** Set CLAUDE.md Status to "Foundation (phases 1 to 4, 5b store) built; next: chat UI plan".
- [ ] **Step 3: Verify** `npm run lint && npm run typecheck && npm test && npm run build`. Expected: green.
- [ ] **Step 4: Commit** `docs: align UI plan prerequisites with foundation exports`
