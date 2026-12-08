import { Notice, type Plugin } from 'obsidian';
import { DisabledPort } from './disabled-port';
import { registerCommands, openHistoryModal, type CommandDeps } from './plugin-commands';
import type { PluginData } from './plugin-data';
import { buildRuntime } from './plugin-deps';
import { wireStartup } from './plugin-startup';
import { activateView, openSettings } from './plugin-view';
import { FxidianSettingTab } from './settings-tab';
import type { ChatController } from './chat/controller';
import { ChatView, VIEW_TYPE } from './ui/chat-view';

export const JSPI_NOTICE = 'fxidian needs a newer Obsidian (WebAssembly JSPI unavailable). Update Obsidian.';

export function wireDisabled(plugin: Plugin): void {
  new Notice(JSPI_NOTICE);
  const port = new DisabledPort();
  plugin.registerView(VIEW_TYPE, (leaf) => new ChatView(leaf, port, () => undefined, () => undefined));
  plugin.addCommand({
    id: 'open-chat',
    name: 'Open chat',
    callback: () => { activateView(plugin.app).catch(console.error); },
  });
}

export function wirePlugin(plugin: Plugin, data: PluginData): ChatController {
  const { app } = plugin;
  const { controller, store, settingsHost } = buildRuntime(plugin, data);
  const deps: CommandDeps = { app, controller, store, data };
  plugin.registerView(
    VIEW_TYPE,
    (leaf) => new ChatView(leaf, controller, () => { openHistoryModal(deps); }, () => { openSettings(app, plugin.manifest.id); }),
  );
  plugin.registerHoverLinkSource('fxidian', { display: 'fxidian', defaultMod: true });
  plugin.addSettingTab(new FxidianSettingTab(app, plugin, settingsHost));
  registerCommands(plugin, deps);
  wireStartup({ plugin, data, controller, store });
  return controller;
}
