import { ItemView, type HoverPopover, type WorkspaceLeaf } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import type { ChatSnapshot } from '../chat/events';
import { mountContextChip } from './context-chip';
import type { Part } from './dom';
import { mountHeader } from './header';
import { MessageList } from './message-list';

export const VIEW_TYPE = 'fxidian-chat';

const JSPI_MESSAGE = 'fxidian needs a newer Obsidian (WebAssembly JSPI unavailable). Update Obsidian.';

const isJspiDisabled = (s: ChatSnapshot): boolean => s.status === 'disabled' && s.reason === 'jspi';
function mountTranscript(parent: HTMLElement, view: ChatView, port: ChatControllerPort): Part {
  const list = new MessageList(parent, view.app, port, () => port.snapshot().context.path ?? '', view);
  view.addChild(list);
  return {
    dispose: () => {
      list.dispose();
      view.removeChild(list);
    },
  };
}

export class ChatView extends ItemView {
  hoverPopover: HoverPopover | null = null;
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
      mountTranscript(root, this, this.port),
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
