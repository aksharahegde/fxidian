import { Component, Notice, setIcon, setTooltip } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import type { Banner } from '../chat/events';
import type { Part } from './dom';

const logError = (err: unknown): void => {
  console.error('fxidian:', err);
};

export class BannerView extends Component implements Part {
  private readonly el: HTMLElement;
  private readonly off: () => void;
  private disposed = false;

  constructor(
    parent: HTMLElement,
    private readonly port: ChatControllerPort,
    private readonly openSettings: () => void,
  ) {
    super();
    this.el = parent.createDiv({ cls: 'fxidian-banner' });
    this.render(port.snapshot().banner);
    this.off = port.events.on('banner', (e) => {
      this.render(e.banner);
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

  private render(banner: Banner | null): void {
    this.el.empty();
    this.el.hidden = banner === null;
    if (banner === null) return;
    this.el.toggleClass('is-error', banner.kind === 'error');
    this.el.toggleClass('is-warning', banner.kind === 'warning');
    this.el.createDiv({ cls: 'fxidian-banner-message', text: banner.message });
    if (banner.code !== undefined) this.renderCode(banner.code);
    if (banner.hint !== undefined) this.el.createDiv({ cls: 'fxidian-muted', text: banner.hint });
    if (banner.actions.length === 0) return;
    const actions = this.el.createDiv({ cls: 'fxidian-banner-actions' });
    if (banner.actions.includes('retry')) {
      actions.createEl('button', { text: 'Retry' }).addEventListener('click', () => {
        this.port.refreshModels().catch(logError);
      });
    }
    if (banner.actions.includes('open-settings')) {
      actions.createEl('button', { text: 'Open settings' }).addEventListener('click', this.openSettings);
    }
  }

  private renderCode(code: string): void {
    const row = this.el.createDiv({ cls: 'fxidian-banner-code' });
    row.createEl('code', { text: code });
    const copy = row.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': 'Copy' } });
    setIcon(copy, 'copy');
    setTooltip(copy, 'Copy');
    copy.addEventListener('click', () => {
      navigator.clipboard
        .writeText(code)
        .then(() => new Notice('Copied'))
        .catch(logError);
    });
  }
}
