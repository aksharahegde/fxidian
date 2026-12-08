export class ThinkingBlock {
  readonly el: HTMLDetailsElement;
  private readonly summary: HTMLElement;
  private readonly text: Text;
  private readonly startedAt = Date.now();
  private timer: number | null;
  private done = false;

  constructor(parent: HTMLElement) {
    this.el = parent.createEl('details', { cls: 'fxidian-thinking', prepend: true });
    this.el.open = true;
    this.summary = this.el.createEl('summary', { cls: 'fxidian-thinking-summary' });
    this.text = document.createTextNode('');
    this.el.createDiv({ cls: 'fxidian-thinking-body' }).appendChild(this.text);
    this.renderSummary();
    this.timer = window.setInterval(() => {
      this.renderSummary();
    }, 1000);
  }

  append(delta: string): void {
    this.text.appendData(delta);
  }

  collapse(): void {
    if (this.done) return;
    this.done = true;
    this.stopTimer();
    this.renderSummary();
    this.el.open = false;
  }

  dispose(): void {
    this.stopTimer();
  }

  private seconds(): number {
    return Math.floor((Date.now() - this.startedAt) / 1000);
  }

  private renderSummary(): void {
    const s = String(this.seconds());
    this.summary.setText(this.done ? `Thought for ${s}s` : `Thinking… ${s}s`);
  }

  private stopTimer(): void {
    if (this.timer === null) return;
    window.clearInterval(this.timer);
    this.timer = null;
  }
}
