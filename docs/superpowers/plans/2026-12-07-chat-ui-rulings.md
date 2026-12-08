# Chat UI plan: execution rulings and deferred items

Decisions made during subagent-driven execution of `2026-12-07-chat-ui.md`, in order. Format: what was decided, why, cost if wrong.

## Rulings

- turn-runner rethrows OllamaCorsError AND OllamaUnreachableError; controller maps each to its banner (T6/T7) — backend now classifies fetch failures itself — cost: none.
- controller keeps last ModelInfo[] and exposes modelInfo(id): ModelInfo | undefined (T7); T14 passes it as BackendDeps.modelInfo — backend needs context length and tool support — cost: none.
- T8 "tracker.reset()" means ToolCallTracker; NoteAttachmentTracker resets via BackendDeps.onSessionReset — avoids double ownership — cost: none.
- T14 builds BackendDeps: wasmUrl = adapter.getResourcePath(normalizePath(manifest.dir + '/fx-core.wasm')); baseInstructions = () => settings.instructionsOverride.trim() || DEFAULT_INSTRUCTIONS; tools = () => buildTools({ app, approver, settings, turn, reporter: channel }); one NoteAttachmentTracker, resolvePrompt = (t, c, n) => resolvePrompt(app, t, c, n, tracker), onSessionReset = () => tracker.reset(); approver = new SessionApprover(createModalPrompt(app), () => settings.autoApply) — plan left wiring implicit — cost: wiring rework if wrong.
- T7 probeStreamingFetch stays for startup/Retry CORS detection; mid-turn CORS comes from the backend — both paths show the same banner — cost: none.
- awaiting-approval is reported by SessionApprover via onPrompt(req) right before the modal; write tools report only applied/rejected — write tools cannot know whether auto-apply skipped the modal — cost: brief said write tools report awaiting-approval
- SessionApprover onPrompt required; T14 wiring passes (req) => channel.report({ callId: req.callId, name: req.tool, outcome: "awaiting-approval" }) — optional callback silently drops pill state — cost: none
- ToolOutcome gains "failed" for post-approval write failures; T6 turn-runner maps applied/rejected/failed from outcomes, failed -> pill status error; awaiting-approval is transient and overridden by tool_end — tool returns {error} objects so libfx tool_end isError may be false — cost: one more union member
- T4 brief "one changed line among 20 unchanged -> count 8" is arithmetically wrong (20 unchanged gives 7); test uses 11+11 unchanged to get count 8 — plan defect, behavior per spec (3 context lines) — cost: none
- interior unchanged run of 7 lines stays expanded (collapse only when hidden > 1) — supersedes brief "7 lines is collapsed" for interior runs; a 1-line collapsed row is worse UX — cost: none
- truncated diff (>2000 rendered rows) requires explicit "Apply changes not shown in this preview" checkbox before Apply — automated security review: approving unseen changes; lazy pagination too costly for a rare case — cost: one extra click on huge edits
- ChatController adds implements ChatControllerPort in T8 (loadChat/retry land there) — plan assigns them to T8; no stubs — cost: none
- T14 startup order = refreshModels() then resumeLast() after onLayoutReady — resume needs installed models for the hint and status — cost: none
- assistant markdown sanitized before MarkdownRenderer (fence-language allowlist, inline-query neutralization, remote images to links, raw media tags escaped) and remote media stripped after render — automated security review HIGH: prompt-injected notes could trigger plugin code blocks or exfiltrate via remote images; keeps native rendering per spec — cost: some fence languages lose highlighting; remote images show as links
- sanitizer applies inline-query and remote-image rules to whole text regardless of fence state; remote reference definitions escaped — regex fence tracking was bypassable; defense must fail closed — cost: fenced code samples containing images/media tags display altered
- assistant markdown rendered by own marked-token-to-DOM renderer, not MarkdownRenderer — regex sanitizing raw markdown was bypassed 3 rounds running (parser differential); own renderer runs no plugin processors and never creates remote-loading elements — cost: no callouts/math/syntax highlight/embeds in chat bubbles; spec section on native rendering superseded for assistant text
- chat history files must also neutralize executable markdown (dataviewjs fences, inline $= queries) on write, reversibly, since opening a chat file in Obsidian runs Dataview — follow-up task T10b after T10 — cost: history escape format change
- unescape floor(n/2) per mark run accepted (equivalent to brief rule, fuzz-verified)
- HistoryModal takes optional 5th ctor arg onDeleted(id) so T14 can start a new chat when the open chat is deleted — otherwise autosave recreates the deleted file — cost: one extra param
- shift-enter/shift-backspace use Obsidian private chooser (selectedItem, values, useSelectedItem) through a runtime-guarded typed accessor; no-op if shape missing — public API exposes no selected item — cost: breaks silently if Obsidian renames internals
- list loaded async in onOpen (getItems is sync), then input event re-runs suggestions; same after delete — cost: none
- FxidianSettingTab(app, plugin, host: SettingsHost) where SettingsHost = { settings(): FxidianSettings; save(patch: Partial<FxidianSettings>): Promise<void>; modelNames(): string[]; testConnection(baseUrl: string): Promise<string> } (returns "Connected · N models" or banner message) — keeps tab free of controller/plugin internals; T14 implements host via checkConnection — cost: none
- Chat/Brainstorm folder rows get a FolderSuggest (AbstractInputSuggest over vault folders) per spec 11 — brief omitted it — cost: one small file
- .fxidian-settings approved as 4th CSS scope root (settings tab cannot live under the 3 named roots) — cost: none
- connectionLabel pluralizes "1 model" — spec N-models copy read as template — cost: none
- T14 wires HistoryModal(app, store, id => controller.loadChat(id), path => open file in new leaf, id => if current chat id === id then controller.newChat()) — cost: none
- T14 registers FxidianSettingTab with host { settings, save: merge+parseSettings+saveData, modelNames from controller models, testConnection: checkConnection -> connectionLabel or banner message } — cost: none
- Notice "Open a regular note to ask about its selection." accepted — chat-folder files are ineligible notes; needs copy — cost: none

## Deferred minors (not fixed)

- Task 1: minor (deferred): mock coverage thin (Modal, Scope.trigger, Fuzzy, controls untested); ButtonComponent.setTooltip lacks data-tooltip; noticeLog never reset; Notice hide/setMessage, Events.offref, global createDiv, DomInfo.parent missing; MarkdownRenderer.render signature odd
- Task 2: minor (deferred): emitter error-log assertion weak; duplicate registration semantics untested; empty Set left; no type-level narrowing test
- Task 3: minor (deferred): fallback bind misbinds on double null-id report; bind ignores name for known id; duplicated test setup; SessionApprover tests in channel.test.ts; no create_note auto-apply test
- Task 3: minor (deferred): reporter listener throw after applied emits failed; openFile throw after successful create reports failed (note exists); ToolStatus/StoredTool lack failed (map to error downstream)
- Task 4: minor (deferred): ignoreNewlineAtEof hides trailing-newline-only edits; 500ms wall-clock asserts may flake on slow CI
- Task 4: minor (deferred): truncation drops context/collapsed rows into one trailing marker (out-of-position on expand); cap dropping 1 row adds count-1 marker; diff-render.ts 144 LOC
- Task 5: minor (deferred): redundant Escape scope handler
- Task 6: minor (deferred): snapshot/message payloads share mutable state; MessageState text-after-tool and removeFrom untested; unknown tool names dropped silently; controller catch drops unknown errors; result typed string; setTimeout in stop test
- Task 7: minor (deferred): banner state lives in ModelCoordinator; completed send clears any banner; probeStreamingFetch has no timeout
- Task 7: minor (deferred): refresh sets idle before syncBackend (send during engine switch); failed first sync leaves selected null but idle; switch-failure banner Retry refreshes instead of retrying chosen model
- Task 8: minor (deferred): resume has no generating guard and unhandled lastChatId.set rejection; retry overwrites current selection; failed beforeSend drops typed prompt
- Task 8: minor (deferred): no test for failed-sync restore keeping fallback hint (test name misleading); fromStored puts tools before text (stored format has no order)
- Task 9: minor (deferred): no-tools label test only echoes fixture
- Task 9: minor (deferred): emit() sets snap.reason but not snap.status; T14 JSPI path must set both (or emit sets both); no controller test for snapshot.reason
- Task 10: minor (deferred): scroll-to-bottom before async renders on load; thinking timer restarts on reopen; missing tests for drift link click via MessageList, pill link not toggling, keyboard toggle; registerHoverLinkSource in T14
- Task 10: minor (deferred): wikilinks split by emphasis markers inside targets; selection quote is plain blockquote (no [!quote]); user-visible fidelity loss (callouts, math, highlight, embeds) in chat bubbles
- Task 12: minor (deferred): Shift+Backspace swallows key when nothing selected; confirm onClose calls close(); mock Scope ignores handler order; no Esc-dismiss confirm test; no fuzzy highlight
- Task 13: minor (deferred): test-connection races (button not disabled); dead fxidian-connection-result class, validatedText placeholder opt, folder-suggest inputEl prop; folder rows skip path guard (.., .obsidian, brainstorm==chat folder); save error not logged; save per keystroke on textarea/free-text model; duplicated Text/TextArea mocks; as never casts in test
- Task 13: minor (deferred): no test for re-selecting placeholder clearing defaultModel
- Task 14: minor (deferred): resolved listener never removed and prune delayed when enabled after startup; onunload dispose test via backend.close + one tick; missing tests (brainstorm prefill, open-history, onDeleted->newChat, open-chat-file Notice, prune gating, startup order, view open after selection attach); onunload during in-flight startup unguarded; settings.lastChatId duplicate source of truth
- Task 14: minor (deferred): open-chat-file test does not assert call order; no test for saved-chat path
- Final review: with fixes (4 Important, 11 Minor); fix wave dispatched with Important 1-4 + Minor 1-7,9-10 equivalents (final-findings.md); deferred: Minor 8 default-model setting vs refresh, Minor 9 URL change no auto refresh, Minor 10 shift-backspace, Minor 11 tool-pills imports tools/names type, Minor 5 dispose mid-turn engine leak

Final-wave deferred also: settings chat-folder change not re-checked against brainstorm folder; startup restore can overlap a send during engine switch; newChat/loadChat ignored without Notice during load; configDir check case-sensitive.
