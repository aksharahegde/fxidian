import { ItemView, type HoverPopover, type WorkspaceLeaf } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import type { ChatSnapshot } from '../chat/events';
import { BannerView } from './banner';
import { Composer } from './composer';
import { mountContextChip } from './context-chip';
import { mountComponent, type Part } from './dom';
import { EmptyState } from './empty-state';
import { LiveRegion } from './live-region';
import { mountHeader } from './header';
import { MessageList } from './message-list';

export const VIEW_TYPE = 'fxidian-chat';
export const VIEW_ICON = 'fxidian';
// Monochrome fxidian.svg (gem + "fx" badge) in Obsidian's 100x100 icon box; follows the theme via currentColor.
export const VIEW_ICON_SVG = `<g transform="scale(0.77) translate(-39 -28)" fill="currentColor">
<mask id="fxidian-badge-cut"><rect width="180" height="180" fill="white"/><rect x="94" y="98" width="72" height="56" rx="16" fill="black"/></mask>
<g mask="url(#fxidian-badge-cut)">
<path d="M78 30 L112 52 L120 100 L90 146 L58 118 L52 70 Z" opacity="0.75"/>
<path d="M78 30 L112 52 L90 96 Z" opacity="0.45"/>
<path d="M90 96 L120 100 L90 146 Z"/>
</g>
<mask id="fxidian-fx-cut"><rect width="180" height="180" fill="white"/><path d="M120 140 V120 Q120 112 128 112 M114 124 H126 M132 122 L146 140 M146 122 L132 140" fill="none" stroke="black" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></mask>
<rect x="100" y="104" width="60" height="44" rx="12" mask="url(#fxidian-fx-cut)"/>
</g>`;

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
  private composer: Composer | null = null;
  private offStatus: (() => void) | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly port: ChatControllerPort,
    private readonly openHistory: () => void,
    private readonly openSettings: () => void,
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
    return VIEW_ICON;
  }

  override onOpen(): Promise<void> {
    this.teardown();
    this.contentEl.addClass('fxidian-view');
    this.build(isJspiDisabled(this.port.snapshot()));
    this.offStatus = this.port.events.on('status', (e) => {
      if (e.status === 'disabled' && e.reason === 'jspi') this.build(true);
    });
    if (this.app.workspace.getActiveViewOfType(ChatView) === this) this.focusComposer();
    this.port.preload();
    return Promise.resolve();
  }

  focusComposer(): void {
    this.composer?.focus();
  }

  prefillComposer(text: string): void {
    this.composer?.prefill(text);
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
    const header = mountHeader(root, this.port, this.openHistory);
    const banner = mountComponent(this, new BannerView(root, this.port, this.openSettings));
    const chip = mountContextChip(root, this.app, this.port);
    const emptyState = mountComponent(
      this,
      new EmptyState(root, this.port, {
        prefill: (text) => {
          this.composer?.prefill(text);
        },
      }),
    );
    const transcript = mountTranscript(root, this, this.port);
    const composer = new Composer(root, this.app, this.port);
    this.composer = composer;
    const live = mountComponent(this, new LiveRegion(root, this.port));
    this.parts = [header, banner, chip, emptyState, transcript, mountComponent(this, composer), live];
  }

  override onResize(): void {
    this.composer?.resize();
  }

  private disposeParts(): void {
    for (const part of this.parts) part.dispose();
    this.parts = [];
    this.composer = null;
  }

  private teardown(): void {
    this.offStatus?.();
    this.offStatus = null;
    this.disposeParts();
  }
}
