import { Component } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import type { Part } from './dom';

export class LiveRegion extends Component implements Part {
  private readonly el: HTMLElement;
  private readonly off: () => void;
  private disposed = false;

  constructor(parent: HTMLElement, port: ChatControllerPort) {
    super();
    this.el = parent.createDiv({ cls: 'fxidian-live', attr: { role: 'status', 'aria-live': 'polite' } });
    this.off = port.events.on('announce', (e) => {
      this.el.setText(e.text);
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.off();
    this.el.remove();
  }

  override onunload(): void {
    this.dispose();
  }
}
