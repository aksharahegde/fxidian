import { Component, setIcon, setTooltip, type App } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import { isBlocked, trackState, type StateTracker } from './chat-state';
import { mountAttachment } from './composer-attachment';
import { canTakeFocus, composerPlaceholder, fitHeight } from './composer-text';
import { logError, type Part } from './dom';

export class Composer extends Component implements Part {
  private readonly root: HTMLElement;
  private readonly input: HTMLTextAreaElement;
  private readonly sendButton: HTMLButtonElement;
  private readonly attachment: Part;
  private readonly tracker: StateTracker;
  private readonly offs: (() => void)[] = [];
  private pending = false;
  private accepted = false;
  private disposed = false;

  constructor(
    parent: HTMLElement,
    private readonly app: App,
    private readonly port: ChatControllerPort,
  ) {
    super();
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
      if (this.tracker.get().status === 'generating') this.port.stop();
      else this.submit();
    });
    this.tracker = trackState(port, () => {
      this.render();
    });
    const ref = app.workspace.on('css-change', () => {
      this.resize();
    });
    this.offs.push(() => {
      app.workspace.offref(ref);
    });
    this.subscribe();
    this.render();
    this.resize();
    this.focusIfFree();
  }

  focus(): void {
    this.input.focus();
  }

  prefill(text: string): void {
    this.input.value = text;
    this.resize();
    this.focus();
  }

  resize(): void {
    fitHeight(this.input, this.root.parentElement?.clientHeight ?? 0);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.tracker.dispose();
    this.attachment.dispose();
    this.root.remove();
  }

  override onunload(): void {
    this.dispose();
  }

  private subscribe(): void {
    const ev = this.port.events;
    this.offs.push(
      ev.on('status', () => {
        this.pending = false;
      }),
      ev.on('message-added', (e) => {
        if (e.message.role === 'user') this.accepted = true;
      }),
      ev.on('turn-ended', () => {
        this.focusIfFree();
      }),
      ev.on('chat-loaded', (e) => {
        if (e.messages.length === 0) this.focusIfFree();
      }),
    );
  }

  private focusIfFree(): void {
    if (canTakeFocus(this.root.parentElement)) this.focus();
  }

  private render(): void {
    const s = this.tracker.get();
    const generating = s.status === 'generating';
    this.input.disabled = isBlocked(s);
    this.input.placeholder = composerPlaceholder(s);
    const label = generating ? 'Stop' : 'Send';
    this.sendButton.disabled = !generating && isBlocked(s);
    this.sendButton.empty();
    setIcon(this.sendButton, generating ? 'square' : 'send');
    setTooltip(this.sendButton, label);
    this.sendButton.setAttribute('aria-label', label);
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape' && this.tracker.get().status === 'generating') {
      e.preventDefault();
      this.port.stop();
      return;
    }
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    this.submit();
  }

  private submit(): void {
    const s = this.tracker.get();
    const raw = this.input.value;
    const text = raw.trim();
    if (text === '' || this.pending || s.status !== 'idle' || isBlocked(s)) return;
    this.pending = true;
    this.accepted = false;
    this.input.value = '';
    this.resize();
    this.port
      .send(text)
      .catch(logError)
      .finally(() => {
        this.pending = false;
        if (this.accepted || this.disposed) return;
        const current = this.input.value;
        this.input.value = current === '' ? raw : raw + '\n' + current;
        this.resize();
      });
  }
}
