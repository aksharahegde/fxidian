# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Status

Phases 1 to 6 built (foundation plus chat UI plan, all automated gates green); next: manual Obsidian checklist (PLAN section 7), then phase 7 release. `docs/PLAN.md` is the source of truth for scope, architecture, and phases; read it before starting any phase. `docs/*.pdf` (the original Gemini transcript) is gitignored and contains libfx API calls that do not exist; PLAN.md section 1 lists the corrections.

## Project

fxidian: minimal Obsidian chat plugin, desktop only (`isDesktopOnly: true`), local Ollama only. Chat with the open note, edit it via approved tool calls, create notes while brainstorming. Chat history persists as Markdown in a vault folder.

Out of scope: history sync, encryption, multiple providers, terminal (`fx-term.wasm`), durable agents, mobile, RAG/embeddings.

## Commands

- `npm run build`: `tsc --noEmit` then esbuild production bundle; emits `main.js` with `node_modules/libfx/fx-core.wasm` embedded (no separate wasm file; BRAT and the installer only fetch `main.js`, `manifest.json`, `styles.css`).
- `npm run dev`: esbuild watch.
- `npm run typecheck`: `tsc --noEmit`.
- `npm run lint`: `eslint .`.
- `npm test`: `vitest run`.

## Architecture rules (non-obvious, from PLAN.md)

- **libfx isolation**: libfx is pre-1.0. Pin `"libfx": "0.0.18"` exactly (no caret). Only `src/backend/libfx-backend.ts` and `src/backend/engine-options.ts` import libfx; everything else talks to the `ChatBackend` interface in `src/backend/types.ts`.
- **libfx API reality** (0.0.18): `engine.prompt(input, { signal })` returns a turn, iterate with `for await`; events are `text_delta | reasoning_delta | user_message | tool_start | tool_end`; `turn.cancel()`, `turn.result`. No `setModel`/`reset`: switch model = `checkpoint()` then `close()` then `createFxEngine({ model, checkpoint })`. Tools are `FxHostTool` with `inputSchema` and `execute(input, context)`. Prompt text goes in `instructions` (max 64 KiB). One prompt at a time per engine.
- **Tool pills keyed by call id**, not tool name (parallel calls of the same tool).
- **Data flow**: composer -> ChatController.send -> backend.send(signal) -> ChatEvent stream -> message-list / tool-pills. Write tools call `approver.confirm(diff)` before `vault.process()`.
- **Vault tools** (keep to 5): `get_active_note`, `read_note`, `search_notes`, `edit_note` (find/replace edits, fail on missing or ambiguous match), `create_note` (refuses existing files). Writes go through a diff modal unless auto-apply is on (off by default).
- **Path guard** (`tools/paths.ts`): reject absolute paths, `..`, `.obsidian/`, the chat folder, non-`.md`. Chat folder is excluded from search and write-protected.
- **Active file drift**: capture the active file path at send time; tools default to it.
- **Network**: streaming uses `fetch` (passed to libfx as custom `fetch`), requiring `OLLAMA_ORIGINS=app://obsidian.md`; detect CORS failure and show a Notice with that env var. `requestUrl` only for non-streaming metadata (`/api/tags`, `/api/show`, `/api/ps`) and loading a model (`/api/generate` without a prompt). Validate Ollama responses with zod.
- **JSPI**: if `supportsJspi()` is false, show a Notice and stay disabled. No fallback backend.

## Chat history

One Markdown file per chat in `fxidian-chats/` (configurable), frontmatter `fxidian: chat` with a stable `id` (also the libfx sessionId). Messages split on `## User · ` / `## Assistant · ` headings; such headings inside bodies are escaped on write so round-trip is lossless. Tool calls stored as collapsed callouts, reasoning not stored. Resolve chats by frontmatter `id`, not path.

Restore order: checkpoint sidecar `<pluginDir>/checkpoints/<id>.bin`; on `FxJournalVersionError`, missing, or stale sidecar (chat file `updated` newer than sidecar mtime), seed from transcript into `instructions`, trimmed oldest-first to fit 64 KiB and ~50% of model context. Sidecars are a cache; prune orphans on load.

## Testing

vitest with an `obsidian` module mock; fake `ChatBackend` for UI controller tests. PLAN.md section 7 has the manual Obsidian checklist.
