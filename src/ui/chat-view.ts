import { ItemView, type WorkspaceLeaf } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import type { ChatSnapshot, UiMessage } from '../chat/events';
import { mountContextChip } from './context-chip';
import type { Part } from './dom';
import { mountHeader } from './header';

export const VIEW_TYPE = 'fxidian-chat';

const JSPI_MESSAGE = 'fxidian needs a newer Obsidian (WebAssembly JSPI unavailable). Update Obsidian.';

const isJspiDisabled = (s: ChatSnapshot): boolean => s.status === 'disabled' && s.reason === 'jspi';
const textOf = (m: UiMessage): string =>
  m.parts.flatMap((p) => (p.kind === 'text' ? [p.text] : [])).join('');

function mountTranscript(parent: HTMLElement, port: ChatControllerPort): Part {
  const root = parent.createDiv({ cls: 'fxidian-messages' });
  const blocks = new Map<string, { el: HTMLElement; text: string }>();
  const add = (m: UiMessage): void => {
    const el = root.createDiv({ cls: 'fxidian-message-block', attr: { 'data-message-id': m.id } });
    const text = textOf(m);
    el.setText(text);
    blocks.set(m.id, { el, text });
  };
  const load = (messages: readonly UiMessage[]): void => {
    root.empty();
    blocks.clear();
    for (const m of messages) add(m);
  };
  load(port.snapshot().messages);
  const offs = [
    port.events.on('chat-loaded', (e) => {
      load(e.messages);
    }),
    port.events.on('message-added', (e) => {
      add(e.message);
    }),
    port.events.on('text-delta', (e) => {
      const block = blocks.get(e.messageId);
      if (!block) return;
      block.text += e.delta;
      block.el.setText(block.text);
    }),
  ];
  return {
    dispose: () => {
      for (const off of offs) off();
      root.remove();
    },
  };
}

export class ChatView extends ItemView {
  private parts: Part[] = [];
  private offStatus: (() => void) | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly port: ChatControllerPort,
    private readonly openHistory: () => void,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE;
  }

  getDisplayText(): string {
    return 'fxidian';
  }

  override getIcon(): string {
    return 'message-square';
  }

  override onOpen(): Promise<void> {
    this.teardown();
    this.contentEl.addClass('fxidian-view');
    this.build(isJspiDisabled(this.port.snapshot()));
    this.offStatus = this.port.events.on('status', (e) => {
      if (e.status === 'disabled' && e.reason === 'jspi') this.build(true);
    });
    return Promise.resolve();
  }

  override onClose(): Promise<void> {
    this.teardown();
    return Promise.resolve();
  }

  private build(jspiDisabled: boolean): void {
    this.disposeParts();
    const root = this.contentEl;
    root.empty();
    if (jspiDisabled) {
      root.createDiv({ cls: 'fxidian-disabled', text: JSPI_MESSAGE });
      return;
    }
    this.parts = [
      mountHeader(root, this.port, this.openHistory),
      mountContextChip(root, this.app, this.port),
      mountTranscript(root, this.port),
    ];
  }

  private disposeParts(): void {
    for (const part of this.parts) part.dispose();
    this.parts = [];
  }

  private teardown(): void {
    this.offStatus?.();
    this.offStatus = null;
    this.disposeParts();
  }
}
