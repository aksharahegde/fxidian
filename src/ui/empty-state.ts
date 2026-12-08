import { Component } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import { isBlocked, trackState, type ChatUiState, type StateTracker } from './chat-state';
import { logError, noteName, type Part } from './dom';

export const BRAINSTORM_PREFILL = 'Brainstorm ideas for a new note about ';

export interface Prefillable {
  prefill(text: string): void;
}

export class EmptyState extends Component implements Part {
  private readonly el: HTMLElement;
  private readonly tracker: StateTracker;
  private readonly offs: (() => void)[] = [];
  private disposed = false;
  private count: number;

  constructor(
    parent: HTMLElement,
    private readonly port: ChatControllerPort,
    private readonly composer: Prefillable,
  ) {
    super();
    this.el = parent.createDiv({ cls: 'fxidian-empty' });
    this.count = port.snapshot().messages.length;
    this.tracker = trackState(port, () => {
      this.render();
    });
    this.render();
    this.offs.push(
      port.events.on('chat-loaded', (e) => {
        this.count = e.messages.length;
        this.render();
      }),
      port.events.on('message-added', () => {
        this.count += 1;
        this.render();
      }),
    );
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.tracker.dispose();
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.el.remove();
  }

  override onunload(): void {
    this.dispose();
  }

  private render(): void {
    this.el.empty();
    this.el.hidden = this.count > 0;
    if (this.count > 0) return;
    const state = this.tracker.get();
    const note = state.include ? state.path : null;
    const title = this.el.createDiv({ cls: 'fxidian-empty-title' });
    if (note === null) {
      title.setText('Ask anything, or open a note to chat about it.');
    } else {
      title.createSpan({ text: 'Ask about ' });
      title.createEl('em', { text: noteName(note) });
    }
    this.renderButtons(state, note !== null);
  }

  private renderButtons(state: ChatUiState, hasNote: boolean): void {
    const blocked = isBlocked(state);
    const buttons = this.el.createDiv({ cls: 'fxidian-empty-actions' });
    if (hasNote) {
      const summarize = buttons.createEl('button', { text: 'Summarize' });
      summarize.disabled = blocked || state.status !== 'idle';
      summarize.addEventListener('click', () => {
        this.port.send('Summarize this note.').catch(logError);
      });
    }
    const brainstorm = buttons.createEl('button', { text: 'Brainstorm' });
    brainstorm.disabled = blocked;
    brainstorm.addEventListener('click', () => {
      this.composer.prefill(BRAINSTORM_PREFILL);
    });
  }
}
