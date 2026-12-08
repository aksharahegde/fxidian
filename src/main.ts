import { Plugin } from 'obsidian';
import type { ChatController } from './chat/controller';
import { supportsJspi } from './backend/libfx-backend';
import { PluginData } from './plugin-data';
import { wireDisabled, wirePlugin } from './plugin-wiring';

export default class FxidianPlugin extends Plugin {
  private readonly pluginData = new PluginData(this);
  private controller: ChatController | null = null;

  override async onload(): Promise<void> {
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
