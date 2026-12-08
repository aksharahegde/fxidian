import { addIcon, Plugin } from 'obsidian';
import type { ChatController } from './chat/controller';
import { supportsJspi } from './backend/libfx-backend';
import { PluginData } from './plugin-data';
import { activateView } from './plugin-view';
import { wireDisabled, wirePlugin } from './plugin-wiring';
import { VIEW_ICON, VIEW_ICON_SVG } from './ui/chat-view';

export default class FxidianPlugin extends Plugin {
  private readonly pluginData = new PluginData(this);
  private controller: ChatController | null = null;

  override async onload(): Promise<void> {
    addIcon(VIEW_ICON, VIEW_ICON_SVG);
    this.addRibbonIcon(VIEW_ICON, 'Open fxidian chat', () => {
      activateView(this.app).catch(console.error);
    });
    await this.pluginData.load();
    if (!supportsJspi()) {
      wireDisabled(this);
      return;
    }
    this.controller = wirePlugin(this, this.pluginData);
  }

  override onunload(): void {
    const controller = this.controller;
    this.controller = null;
    controller?.dispose().catch((err: unknown) => {
      console.error('fxidian: dispose failed', err);
    });
  }
}
