import { Notice, PluginSettingTab, type App, type Plugin } from 'obsidian';
import type { ConnectionResult } from './chat/connection';
import type { FxidianSettings } from './settings';
import { buildBehavior, buildConnection, buildFiles, buildModel, type GroupContext } from './settings-groups';

export interface SettingsHost {
  settings(): FxidianSettings;
  save(patch: Partial<FxidianSettings>): Promise<void>;
  modelNames(): string[];
  testConnection(baseUrl: string): Promise<string>;
}

export function connectionLabel(result: ConnectionResult): string {
  if (!result.ok) return result.banner.message;
  const n = result.models.length;
  return `Connected · ${String(n)} ${n === 1 ? 'model' : 'models'}`;
}

export class FxidianSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    plugin: Plugin,
    private readonly host: SettingsHost,
  ) {
    super(app, plugin);
  }

  override display(): void {
    const container = this.containerEl;
    container.empty();
    container.addClass('fxidian-settings');
    const ctx: GroupContext = {
      app: this.app,
      container,
      settings: this.host.settings(),
      save: (patch) => {
        this.host.save(patch).catch(() => new Notice('Could not save settings.'));
      },
      modelNames: this.host.modelNames(),
      testConnection: (url) => this.host.testConnection(url),
    };
    buildConnection(ctx);
    buildModel(ctx);
    buildBehavior(ctx);
    buildFiles(ctx);
  }
}
