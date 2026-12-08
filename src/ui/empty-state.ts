import { Component } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import type { Part } from './dom';

export interface Prefillable {
  prefill(text: string): void;
}

const basename = (path: string): string => (path.split('/').pop() ?? path).replace(/\.md$/, '');

export class EmptyState extends Component implements Part {
  private readonly el: HTMLElement;
  private readonly offs: (() => void)[] = [];
  private disposed = false;
  private count: number;
  private path: string | null;

  constructor(
    parent: HTMLElement,
    private readonly port: ChatControllerPort,
    private readonly composer: Prefillable,
  ) {
    super();
    this.el = parent.createDiv({ cls: 'fxidian-empty' });
    const snap = port.snapshot();
    this.count = snap.messages.length;
    this.path = snap.context.path;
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
      port.events.on('context', (e) => {
        this.path = e.context.path;
        this.render();
      }),
    );
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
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
    const { path } = this;
    if (path === null) {
      this.el.createDiv({ cls: 'fxidian-empty-title', text: 'Ask anything, or open a note to chat about it.' });
    } else {
      const title = this.el.createDiv({ cls: 'fxidian-empty-title' });
      title.createSpan({ text: 'Ask about ' });
      title.createEl('em', { text: basename(path) });
    }
    const buttons = this.el.createDiv({ cls: 'fxidian-empty-actions' });
    if (path !== null) {
      buttons.createEl('button', { text: 'Summarize' }).addEventListener('click', () => {
        this.port.send('Summarize this note.').catch((err: unknown) => {
          console.error('fxidian:', err);
        });
      });
    }
    buttons.createEl('button', { text: 'Brainstorm' }).addEventListener('click', () => {
      this.composer.prefill('Brainstorm ideas for a new note about ');
    });
  }
}
