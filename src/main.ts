import { Plugin } from 'obsidian';
import { parseSettings, type FxidianSettings } from './settings';

export default class FxidianPlugin extends Plugin {
  override settings: FxidianSettings = parseSettings(undefined);

  override async onload(): Promise<void> {
    await this.loadSettings();
  }

  async loadSettings(): Promise<void> {
    this.settings = parseSettings(await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
