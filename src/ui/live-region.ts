import { Component } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import type { Part } from './dom';

export class LiveRegion extends Component implements Part {
  private readonly el: HTMLElement;
  private readonly off: () => void;
  private frame: number | null = null;
  private disposed = false;

  constructor(parent: HTMLElement, port: ChatControllerPort) {
    super();
    this.el = parent.createDiv({ cls: 'fxidian-live', attr: { role: 'status', 'aria-live': 'polite' } });
    this.off = port.events.on('announce', (e) => {
      this.announce(e.text);
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.off();
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.el.remove();
  }

  override onunload(): void {
    this.dispose();
  }

  private announce(text: string): void {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.el.setText('');
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.el.setText(text);
    });
  }
}
