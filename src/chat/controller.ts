import type { PromptContext } from '../backend/types';
import type { ModelInfo } from '../ollama/models';
import type { ControllerDeps } from './controller-deps';
import { Emitter } from './emitter';
import type { ChatSnapshot, ChatViewEvent, SelectionAttachment, UiPart } from './events';
import { MessageState } from './message-state';
import { ModelCoordinator } from './models';
import type { ChatControllerPort } from './port';
import { SessionManager } from './session-manager';
import { initialSnapshot, type SnapshotFields } from './snapshot';
import { OutcomeRouter } from './outcome-router';
import { runTurn, type TurnResult } from './turn-runner';

export type { ControllerDeps } from './controller-deps';

export class ChatController implements ChatControllerPort {
  readonly events = new Emitter<ChatViewEvent>();
  private readonly state = new MessageState();
  private readonly router = new OutcomeRouter(this.state, (e) => { this.emit(e); });
  private snap: SnapshotFields = initialSnapshot();
  private abort: AbortController | null = null;
  private readonly models: ModelCoordinator;
  private readonly sessions: SessionManager;
  private readonly offReport: () => void;

  constructor(private readonly deps: ControllerDeps) {
    this.models = new ModelCoordinator(deps, this.snap, (e) => { this.emit(e); });
    this.sessions = new SessionManager({
      deps, state: this.state, snap: this.snap, models: this.models,
      emit: (e) => { this.emit(e); },
      reset: () => { deps.approver.resetSession(); this.router.reset(); },
      turnActive: () => this.abort !== null,
    });
    this.offReport = deps.channel.onReport((e) => { this.router.handle(e.callId, e.name, e.outcome); });
  }

  get chatId(): string {
    return this.sessions.id;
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
    this.emit({ type: 'context', context: (this.snap.context = { ...this.snap.context, ...patch }) });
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
    await this.models.select(id);
  }

  refreshModels = (): Promise<void> => this.models.refresh();

  /** Loads the selected model so the first message does not wait for it; load errors surface on send. */
  preload(): void {
    const { status, selected } = this.snap;
    if (status === 'idle' && selected !== null) void this.deps.client.loadedContext(selected);
  }

  modelInfo = (id: string): ModelInfo | undefined => this.models.info(id);

  async newChat(): Promise<void> {
    if (this.abort || this.sessions.loading) return;
    if (await this.sessions.fresh()) this.setIncludeNote(true);
  }

  async loadChat(id: string): Promise<void> {
    if (this.abort || this.sessions.loading) return;
    await this.sessions.load(id);
  }

  resumeLast = (): Promise<void> => this.sessions.resume();

  async retry(): Promise<void> {
    if (this.abort) return;
    const prior = await this.sessions.rewind();
    if (prior === null) return;
    this.attachSelection(prior.selection);
    await this.send(prior.text);
  }

  async send(raw: string): Promise<void> {
    const text = raw.trim();
    if (text === '' || this.abort || this.sessions.loading) return;
    const abort = (this.abort = new AbortController());
    if (!(await this.sessions.beforeSend())) return void (this.abort = null);
    const { path: activePath, include: includeNote } = this.snap.context;
    const selection = this.snap.selection ?? undefined;
    const ctx: PromptContext = { activePath, includeNote, selection };
    this.router.reset();
    this.setStatus('generating');
    this.addMessage('user', [{ kind: 'text', text }], selection);
    this.attachSelection(null);
    const reply = this.addMessage('assistant', [], undefined, this.snap.selected ?? this.deps.settings().defaultModel);
    let result: TurnResult = 'error';
    try {
      result = await runTurn({
        backend: this.deps.backend, text, ctx, signal: abort.signal, messageId: reply,
        tracker: this.router.tracker, outcomes: this.router.outcomes, emit: (e) => { this.emit(e); },
        showReasoning: this.deps.settings().thinking !== 'hide',
      });
    } catch (err) {
      this.models.reportTurnError(err);
    } finally {
      if (result !== 'error') await this.sessions.persist();
      this.abort = null;
      this.models.settle();
    }
    if (result === 'complete') this.models.setBanner(null);
    if (result !== 'error') this.emit({ type: 'announce', text: result === 'complete' ? 'Assistant replied' : 'Stopped' });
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
    if (e.type === 'status') this.snap.reason = e.reason ?? null;
    this.state.apply(e);
    this.events.emit(e);
  }
}
