export class ThinkingBlock {
  readonly el: HTMLDetailsElement;
  private readonly summary: HTMLElement;
  private readonly text: Text;
  private readonly startedAt = Date.now();
  private timer: number | null;
  private done: boolean;
  private readonly replay: boolean;

  constructor(parent: HTMLElement, opts: { replay?: boolean } = {}) {
    this.el = parent.createEl('details', { cls: 'fxidian-thinking' });
    this.replay = opts.replay === true;
    this.el.open = !this.replay;
    this.summary = this.el.createEl('summary', { cls: 'fxidian-thinking-summary' });
    this.done = opts.replay === true;
    this.text = document.createTextNode('');
    this.el.createDiv({ cls: 'fxidian-thinking-body' }).appendChild(this.text);
    this.renderSummary();
    this.timer = this.replay ? null : window.setInterval(() => { this.renderSummary(); }, 1000);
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
    if (this.replay) {
      this.summary.setText('Thought');
      return;
    }
    const n = this.seconds();
    if (this.done) this.summary.setText(n < 1 ? 'Thought for <1s' : `Thought for ${String(n)}s`);
    else this.summary.setText(`Thinking… ${String(n)}s`);
  }

  private stopTimer(): void {
    if (this.timer === null) return;
    window.clearInterval(this.timer);
    this.timer = null;
  }
}
