import { Component, type App, type HoverParent } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import type { ToolPillState, UiMessage } from '../chat/events';
import { copyText } from './clipboard';
import { iconButton } from './dom';
import { labelOf, selectionCallout } from './message-format';
import { renderEndLine } from './message-end';
import { renderMarkdown } from './markdown/render';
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
  private currentThinking: ThinkingBlock | null = null;
  private readonly thinkingBlocks: ThinkingBlock[] = [];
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
      iconButton(row, 'copy', 'Copy', () => void copyText(this.segments.map((s) => s.raw).join('\n\n'))).addClass('fxidian-copy');
    }
    this.body = this.el.createDiv({ cls: 'fxidian-message-body' });
    bindInternalLinks(this, this.el, this.app, this.sourcePath, opts.hoverParent);
    this.register(() => { for (const t of this.thinkingBlocks) t.dispose(); });
    this.populate(m, opts.streaming);
  }

  appendText(delta: string): void {
    this.endThinking();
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

  appendReasoning(delta: string, replay = false): void {
    if (!this.currentThinking) {
      this.currentThinking = new ThinkingBlock(this.body, { replay });
      this.thinkingBlocks.push(this.currentThinking);
      this.current = null;
    }
    this.currentThinking.append(delta);
  }

  upsertTool(t: ToolPillState): void {
    this.endThinking();
    const existing = this.pills.get(t.callId);
    if (existing) {
      updatePill(existing, t);
      return;
    }
    this.pills.set(t.callId, renderPill(this.body, t));
    this.current = null;
  }

  finish(outcome: 'complete' | 'stopped' | 'error', error?: string): Promise<void> {
    if (this.finished) return Promise.resolve();
    this.finished = true;
    this.endThinking();
    this.current = null;
    for (const s of this.segments) {
      if (s.raw !== '') this.renderSegment(s);
      else s.holder.remove();
    }
    renderEndLine(this.body, this.port, this.isLast(), outcome, error);
    return Promise.resolve();
  }

  private populate(m: UiMessage, streaming: boolean): void {
    if (m.selection) this.markdown(this.body, selectionCallout(m.selection.notePath, m.selection.text));
    for (const part of m.parts) {
      if (part.kind === 'tool') this.upsertTool(part.tool);
      else if (part.kind === 'reasoning') this.appendReasoning(part.text, !streaming);
      else if (streaming) this.appendText(part.text);
      else this.addRendered(part.text);
    }
    if (!streaming) {
      this.endThinking();
      if (m.outcome) renderEndLine(this.body, this.port, this.isLast(), m.outcome, m.error);
    }
  }

  private endThinking(): void {
    this.currentThinking?.collapse();
    this.currentThinking = null;
  }

  private addRendered(text: string): void {
    this.endThinking();
    const seg: Segment = { holder: this.body.createDiv(), node: null, raw: text };
    this.segments.push(seg);
    this.renderSegment(seg);
  }

  private renderSegment(seg: Segment): void {
    seg.holder.className = 'fxidian-md';
    this.markdown(seg.holder, seg.raw);
  }

  private markdown(into: HTMLElement, md: string): void {
    into.empty();
    renderMarkdown(md, into);
  }
}
