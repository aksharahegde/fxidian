import { Component, setIcon, setTooltip, type App } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import type { ChatStatus } from '../chat/events';
import { mountAttachment } from './composer-attachment';
import { composerPlaceholder } from './composer-text';
import type { Part } from './dom';

const MAX_HEIGHT_RATIO = 0.4;
const logError = (err: unknown): void => {
  console.error('fxidian:', err);
};

export class Composer extends Component implements Part {
  private readonly root: HTMLElement;
  private readonly input: HTMLTextAreaElement;
  private readonly sendButton: HTMLButtonElement;
  private readonly attachment: Part;
  private readonly offs: (() => void)[] = [];
  private status: ChatStatus;
  private reason: string | null;
  private selected: string | null;
  private notePath: string | null;
  private include: boolean;
  private disposed = false;

  constructor(
    parent: HTMLElement,
    private readonly app: App,
    private readonly port: ChatControllerPort,
  ) {
    super();
    const snap = port.snapshot();
    ({ status: this.status, reason: this.reason, selected: this.selected } = snap);
    ({ path: this.notePath, include: this.include } = snap.context);
    this.root = parent.createDiv({ cls: 'fxidian-composer' });
    this.attachment = mountAttachment(this.root, port);
    const row = this.root.createDiv({ cls: 'fxidian-composer-row' });
    this.input = row.createEl('textarea', { cls: 'fxidian-input', attr: { rows: 1 } });
    this.sendButton = row.createEl('button', { cls: ['clickable-icon', 'mod-cta'] });
    this.input.addEventListener('keydown', (e) => {
      this.onKey(e);
    });
    this.input.addEventListener('input', () => {
      this.resize();
    });
    this.sendButton.addEventListener('click', () => {
      if (this.status === 'generating') this.port.stop();
      else this.submit();
    });
    const ref = app.workspace.on('css-change', () => {
      this.resize();
    });
    this.offs.push(() => {
      app.workspace.offref(ref);
    });
    this.subscribe();
    this.render();
    this.focus();
  }

  focus(): void {
    this.input.focus();
  }

  prefill(text: string): void {
    this.input.value = text;
    this.resize();
    this.focus();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.attachment.dispose();
    this.root.remove();
  }

  override onunload(): void {
    this.dispose();
  }

  private subscribe(): void {
    const ev = this.port.events;
    this.offs.push(
      ev.on('status', (e) => {
        this.status = e.status;
        this.reason = e.reason ?? null;
        this.render();
      }),
      ev.on('models', (e) => {
        this.selected = e.selected;
        this.render();
      }),
      ev.on('context', (e) => {
        ({ path: this.notePath, include: this.include } = e.context);
        this.render();
      }),
      ev.on('turn-ended', () => {
        this.focus();
      }),
      ev.on('chat-loaded', (e) => {
        if (e.messages.length === 0) this.focus();
      }),
    );
  }

  private get blocked(): boolean {
    return this.status === 'disabled' || this.selected === null;
  }

  private render(): void {
    const generating = this.status === 'generating';
    this.input.disabled = this.blocked;
    this.input.placeholder = composerPlaceholder(this.blocked, this.reason, this.notePath, this.include);
    const label = generating ? 'Stop' : 'Send';
    this.sendButton.disabled = this.blocked;
    this.sendButton.empty();
    setIcon(this.sendButton, generating ? 'square' : 'send');
    setTooltip(this.sendButton, label);
    this.sendButton.setAttribute('aria-label', label);
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape' && this.status === 'generating') {
      this.port.stop();
      return;
    }
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    this.submit();
  }

  private submit(): void {
    const text = this.input.value.trim();
    if (text === '' || this.status !== 'idle' || this.blocked) return;
    this.input.value = '';
    this.resize();
    this.port.send(text).catch(logError);
  }

  private resize(): void {
    this.input.style.height = 'auto';
    const viewHeight = this.root.parentElement?.clientHeight ?? 0;
    const cap = viewHeight > 0 ? viewHeight * MAX_HEIGHT_RATIO : Infinity;
    this.input.style.height = String(Math.min(this.input.scrollHeight, cap)) + 'px';
  }
}
