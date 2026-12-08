import type { Plugin } from 'obsidian';
import type { ChatController } from './chat/controller';
import type { VaultChatStore } from './history/store';
import type { PluginData } from './plugin-data';
import { eligibleNotePath } from './ui/active-note';

interface StartupDeps {
  plugin: Plugin;
  data: PluginData;
  controller: ChatController;
  store: Pick<VaultChatStore, 'pruneOrphans'>;
}

const report = (what: string) => (err: unknown): void => {
  console.error(`fxidian: ${what} failed`, err);
};

export function wireStartup({ plugin, data, controller, store }: StartupDeps): void {
  const { workspace, metadataCache } = plugin.app;
  const syncActiveNote = (): void => {
    controller.setActiveNote(eligibleNotePath(workspace.getActiveFile(), data.settings.chatFolder));
  };
  plugin.registerEvent(workspace.on('active-leaf-change', syncActiveNote));
  plugin.registerEvent(workspace.on('file-open', syncActiveNote));

  let layoutReady = false;
  let resolved = false;
  let pruned = false;
  const tryPrune = (): void => {
    if (!layoutReady || !resolved || pruned) return;
    pruned = true;
    store.pruneOrphans().catch(report('pruning orphan checkpoints'));
  };
  plugin.registerEvent(metadataCache.on('resolved', () => {
    resolved = true;
    tryPrune();
  }));
  workspace.onLayoutReady(() => {
    layoutReady = true;
    syncActiveNote();
    tryPrune();
    controller
      .refreshModels()
      .then(() => controller.resumeLast())
      .catch(report('startup'));
  });
}
