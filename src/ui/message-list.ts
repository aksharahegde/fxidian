import { Component, type App, type HoverParent } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import type { UiMessage } from '../chat/events';
import { MessageBlock } from './message-block';
import { createAutoScroll, type AutoScroll } from './scroll';

export class MessageList extends Component {
  private readonly wrap: HTMLElement;
  private readonly scroller: HTMLElement;
  private readonly follow: AutoScroll;
  private readonly blocks = new Map<string, MessageBlock>();
  private readonly offs: (() => void)[] = [];
  private lastId: string | null = null;
  private disposed = false;

  constructor(
    parent: HTMLElement,
    private readonly app: App,
    private readonly port: ChatControllerPort,
    private readonly sourcePath: () => string,
    private readonly hoverParent: HoverParent,
  ) {
    super();
    this.wrap = parent.createDiv({ cls: 'fxidian-messages-wrap' });
    this.scroller = this.wrap.createDiv({ cls: 'fxidian-messages' });
    const jump = this.wrap.createEl('button', { cls: 'fxidian-jump', text: '↓ New messages' });
    jump.hidden = true;
    this.follow = createAutoScroll(this.scroller, jump);
    const snap = port.snapshot();
    this.loadMessages(snap.messages, snap.status === 'generating');
    this.subscribe();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.follow.dispose();
    this.clear();
    this.wrap.remove();
  }

  override onunload(): void {
    this.dispose();
  }

  private subscribe(): void {
    const ev = this.port.events;
    const grow = (): void => {
      this.follow.notifyGrowth();
    };
    this.offs.push(
      ev.on('chat-loaded', (e) => {
        this.loadMessages(e.messages, false);
        this.follow.scrollToBottom();
      }),
      ev.on('message-added', (e) => {
        this.removeRetry();
        this.lastId = e.message.id;
        this.add(e.message, e.message.role === 'assistant' && e.message.outcome === undefined);
        if (e.message.role === 'user') this.follow.scrollToBottom();
        else grow();
      }),
      ev.on('text-delta', (e) => {
        this.blocks.get(e.messageId)?.appendText(e.delta);
        grow();
      }),
      ev.on('reasoning-delta', (e) => {
        this.blocks.get(e.messageId)?.appendReasoning(e.delta);
        grow();
      }),
      ev.on('tool', (e) => {
        this.blocks.get(e.messageId)?.upsertTool(e.tool);
        grow();
      }),
      ev.on('turn-ended', (e) => {
        void this.blocks
          .get(e.messageId)
          ?.finish(e.outcome, e.error)
          .then(grow);
      }),
    );
  }

  private loadMessages(messages: readonly UiMessage[], generating: boolean): void {
    this.clear();
    const last = messages.length - 1;
    this.lastId = messages[last]?.id ?? null;
    messages.forEach((m, i) => {
      this.add(m, generating && i === last && m.role === 'assistant' && m.outcome === undefined);
    });
  }

  private add(message: UiMessage, streaming: boolean): void {
    const block = new MessageBlock(this.scroller, {
      app: this.app,
      port: this.port,
      message,
      sourcePath: this.sourcePath(),
      streaming,
      hoverParent: this.hoverParent,
      isLast: () => this.lastId === message.id,
    });
    this.blocks.set(message.id, block);
    this.addChild(block);
  }

  private removeRetry(): void {
    if (this.lastId === null) return;
    this.blocks.get(this.lastId)?.el.querySelector('.fxidian-retry')?.remove();
  }

  private clear(): void {
    for (const block of this.blocks.values()) {
      this.removeChild(block);
      block.el.remove();
    }
    this.blocks.clear();
  }
}
