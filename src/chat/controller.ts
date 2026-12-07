import type { ToolOutcome } from '../approval/channel';
import type { PromptContext } from '../backend/types';
import { OllamaCorsError, OllamaUnreachableError } from '../ollama/errors';
import { corsBanner, unreachableBanner } from './banners';
import type { ControllerDeps } from './controller-deps';
import { Emitter } from './emitter';
import type { Banner, ChatSnapshot, ChatViewEvent, ModelOption, SelectionAttachment, UiPart } from './events';
import { MessageState } from './message-state';
import { initialSnapshot, type SnapshotFields } from './snapshot';
import { ToolCallTracker } from './tool-tracker';
import { runTurn } from './turn-runner';

export type { ControllerDeps } from './controller-deps';

export class ChatController {
  readonly events = new Emitter<ChatViewEvent>();
  private readonly state = new MessageState();
  private readonly tracker = new ToolCallTracker();
  private readonly outcomes = new Map<string, ToolOutcome>();
  private snap: SnapshotFields = initialSnapshot();
  private abort: AbortController | null = null;
  private chatId: string;
  private readonly offReport: () => void;

  constructor(private readonly deps: ControllerDeps) {
    this.chatId = deps.newId();
    this.offReport = deps.channel.onReport((e) => { this.onOutcome(e.callId, e.name, e.outcome); });
  }

  snapshot(): ChatSnapshot {
    return { ...this.snap, messages: this.state.messages };
  }

  setActiveNote(path: string | null): void {
    this.patchContext({ path });
  }

  setIncludeNote(include: boolean): void {
    this.patchContext({ include });
  }

  private patchContext(patch: Partial<ChatSnapshot['context']>): void {
    this.snap.context = { ...this.snap.context, ...patch };
    this.emit({ type: 'context', context: this.snap.context });
  }

  attachSelection(sel: SelectionAttachment | null): void {
    this.snap.selection = sel;
    this.emit({ type: 'selection', selection: sel });
  }

  stop(): void {
    this.abort?.abort();
  }

  async dispose(): Promise<void> {
    this.stop();
    this.offReport();
    await this.deps.backend.close();
  }

  async setModel(id: string): Promise<void> {
    if (this.abort) return;
    await this.deps.backend.setModel(id);
    this.snap.selected = id;
    this.emit({ type: 'models', models: this.snap.models, selected: id });
  }

  async refreshModels(): Promise<void> {
    const infos = await this.deps.client.listModels();
    const models: ModelOption[] = infos.map((m) => ({ id: m.name, label: m.name, supportsTools: m.supportsTools }));
    const preferred = this.deps.settings().defaultModel;
    const pick = [this.snap.selected, preferred].find((id) => models.some((m) => m.id === id));
    const selected = pick ?? models[0]?.id ?? null;
    Object.assign(this.snap, { models, selected });
    this.emit({ type: 'models', models, selected });
  }

  async newChat(): Promise<void> {
    if (this.abort) return;
    await this.deps.backend.reset(undefined, (this.chatId = this.deps.newId()));
    this.deps.approver.resetSession();
    this.tracker.reset();
    this.outcomes.clear();
    this.emit({ type: 'chat-loaded', messages: [] });
    this.setIncludeNote(true);
  }

  async send(raw: string): Promise<void> {
    const text = raw.trim();
    if (text === '' || this.abort) return;
    const abort = (this.abort = new AbortController());
    const { path: activePath, include: includeNote } = this.snap.context;
    const selection = this.snap.selection ?? undefined;
    const ctx: PromptContext = { activePath, includeNote, selection };
    this.outcomes.clear();
    this.tracker.reset();
    this.setStatus('generating');
    this.addMessage('user', [{ kind: 'text', text }], selection);
    this.attachSelection(null);
    const reply = this.addMessage('assistant', [], undefined, this.snap.selected ?? this.deps.settings().defaultModel);
    let result = 'error';
    try {
      result = await runTurn({
        backend: this.deps.backend, text, ctx, signal: abort.signal, messageId: reply,
        tracker: this.tracker, outcomes: this.outcomes, emit: (e) => { this.emit(e); },
      });
    } catch (err) {
      if (err instanceof OllamaCorsError) this.showBanner(corsBanner());
      else if (err instanceof OllamaUnreachableError) this.showBanner(unreachableBanner(this.deps.settings().ollamaBaseUrl));
    } finally {
      this.abort = null;
      this.setStatus('idle');
    }
    if (result === 'complete') this.emit({ type: 'announce', text: 'Assistant replied' });
    if (result === 'stopped') this.emit({ type: 'announce', text: 'Stopped' });
  }

  private onOutcome(callId: string | null, name: Parameters<ToolCallTracker['bind']>[0], outcome: ToolOutcome): void {
    const id = this.tracker.bind(name, callId);
    if (id === null) return;
    this.outcomes.set(id, outcome);
    const found = this.state.findTool(id);
    if (!found) return;
    const status = outcome === 'failed' ? 'error' : outcome;
    this.emit({ type: 'tool', messageId: found.messageId, tool: { ...found.tool, status } });
  }

  private showBanner(banner: Banner): void {
    this.snap.banner = banner;
    this.emit({ type: 'banner', banner });
  }

  private addMessage(role: 'user' | 'assistant', parts: UiPart[], selection?: SelectionAttachment, model?: string): string {
    const id = this.deps.newId();
    this.emit({ type: 'message-added', message: { id, role, createdAt: this.deps.now(), parts, selection, model } });
    return id;
  }

  private setStatus(status: ChatSnapshot['status']): void {
    this.snap.status = status;
    this.emit({ type: 'status', status });
  }

  private emit(e: ChatViewEvent): void {
    this.state.apply(e);
    this.events.emit(e);
  }
}
