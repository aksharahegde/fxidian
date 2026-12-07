import { Component, MarkdownRenderer, Notice, type App, type HoverParent } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import type { ToolPillState, UiMessage } from '../chat/events';
import { iconButton } from './dom';
import { labelOf, selectionCallout } from './message-format';
import { renderEndLine } from './message-end';
import { neutralizeRemote, sanitizeMarkdown } from './safe-markdown';
import { bindInternalLinks } from './message-links';
import { ThinkingBlock } from './thinking-block';
import { renderPill, updatePill } from './tool-pills';

interface Segment {
  holder: HTMLElement;
  node: Text | null;
  raw: string;
}

export interface MessageBlockOptions {
  app: App;
  port: ChatControllerPort;
  message: UiMessage;
  sourcePath: string;
  streaming: boolean;
  hoverParent: HoverParent;
  isLast: () => boolean;
}

export class MessageBlock extends Component {
  readonly el: HTMLElement;
  private readonly body: HTMLElement;
  private readonly segments: Segment[] = [];
  private readonly pills = new Map<string, HTMLElement>();
  private readonly app: App;
  private readonly port: ChatControllerPort;
  private readonly sourcePath: string;
  private readonly isLast: () => boolean;
  private current: Segment | null = null;
  private thinking: ThinkingBlock | null = null;
  private finished = false;

  constructor(parent: HTMLElement, opts: MessageBlockOptions) {
    super();
    const m = opts.message;
    this.app = opts.app;
    this.port = opts.port;
    this.sourcePath = opts.sourcePath;
    this.isLast = opts.isLast;
    this.el = parent.createDiv({ cls: ['fxidian-message-block', `is-${m.role}`], attr: { 'data-message-id': m.id } });
    const row = this.el.createDiv({ cls: 'fxidian-message-label' });
    row.createSpan({ text: labelOf(m) });
    if (m.role === 'assistant') {
      iconButton(row, 'copy', 'Copy', () => void this.copy()).addClass('fxidian-copy');
    }
    this.body = this.el.createDiv({ cls: 'fxidian-message-body' });
    bindInternalLinks(this, this.el, this.app, this.sourcePath, opts.hoverParent);
    this.register(() => this.thinking?.dispose());
    this.populate(m, opts.streaming);
  }

  appendText(delta: string): void {
    this.thinking?.collapse();
    if (!this.current) {
      const holder = this.body.createDiv({ cls: 'fxidian-streaming' });
      const node = document.createTextNode('');
      holder.appendChild(node);
      this.current = { holder, node, raw: '' };
      this.segments.push(this.current);
    }
    this.current.node?.appendData(delta);
    this.current.raw += delta;
  }

  appendReasoning(delta: string): void {
    this.thinking ??= new ThinkingBlock(this.body);
    this.thinking.append(delta);
  }

  upsertTool(t: ToolPillState): void {
    this.thinking?.collapse();
    const existing = this.pills.get(t.callId);
    if (existing) {
      updatePill(existing, t);
      return;
    }
    this.pills.set(t.callId, renderPill(this.body, t));
    this.current = null;
  }

  async finish(outcome: 'complete' | 'stopped' | 'error', error?: string): Promise<void> {
    if (this.finished) return;
    this.finished = true;
    this.thinking?.collapse();
    this.current = null;
    await Promise.all(this.segments.map((s) => this.finishSegment(s)));
    renderEndLine(this.body, this.port, this.isLast(), outcome, error);
  }

  private populate(m: UiMessage, streaming: boolean): void {
    if (m.reasoning) this.appendReasoning(m.reasoning);
    if (m.selection) void this.markdown(this.body, selectionCallout(m.selection.notePath, m.selection.text));
    for (const part of m.parts) {
      if (part.kind === 'tool') this.upsertTool(part.tool);
      else if (streaming) this.appendText(part.text);
      else this.addRendered(part.text);
    }
    if (!streaming) {
      this.thinking?.collapse();
      if (m.outcome) renderEndLine(this.body, this.port, this.isLast(), m.outcome, m.error);
    }
  }

  private finishSegment(seg: Segment): Promise<void> {
    if (seg.raw !== '') return this.renderSegment(seg);
    seg.holder.remove();
    return Promise.resolve();
  }

  private addRendered(text: string): void {
    const seg: Segment = { holder: this.body.createDiv(), node: null, raw: text };
    this.segments.push(seg);
    void this.renderSegment(seg);
  }

  private renderSegment(seg: Segment): Promise<void> {
    seg.holder.className = 'fxidian-md';
    return this.markdown(seg.holder, seg.raw);
  }

  private async markdown(into: HTMLElement, md: string): Promise<void> {
    into.empty();
    try {
      await MarkdownRenderer.render(this.app, sanitizeMarkdown(md), into, this.sourcePath, this);
      neutralizeRemote(into);
    } catch (err) {
      console.error('fxidian: markdown render failed', err);
      into.setText(md);
    }
  }

  private async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.segments.map((s) => s.raw).join('\n\n'));
      new Notice('Copied');
    } catch {
      new Notice('Copy failed');
    }
  }
}
