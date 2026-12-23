import type { Plugin, TFile, WorkspaceLeaf } from 'obsidian';
import type { ChatController } from './chat/controller';
import type { VaultChatStore } from './history/store';
import type { PluginData } from './plugin-data';
import { chatViewOf } from './plugin-view';
import { eligibleNotePath } from './ui/active-note';
import { VIEW_TYPE } from './ui/chat-view';

interface StartupDeps {
  plugin: Plugin;
  data: PluginData;
  controller: ChatController;
  store: Pick<VaultChatStore, 'pruneOrphans'>;
}

const report = (what: string) => (err: unknown): void => {
  console.error(`fxidian: ${what} failed`, err);
};

function leafFile(leaf: WorkspaceLeaf): TFile | null {
  const { file } = leaf.view as { file?: TFile | null };
  return file ?? null;
}

export function wireStartup({ plugin, data, controller, store }: StartupDeps): void {
  const { workspace, metadataCache } = plugin.app;
  const syncActiveNote = (): void => {
    const folder = data.settings.chatFolder;
    const active = eligibleNotePath(workspace.getActiveFile(), folder);
    if (active !== null) {
      controller.setActiveNote(active);
      return;
    }
    const remains = workspace.getLeavesOfType('markdown').some((leaf) => eligibleNotePath(leafFile(leaf), folder) !== null);
    if (!remains) controller.setActiveNote(null);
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
      .then(() => {
        // A view restored at launch opened before any model was selected. Wait for the resumed chat to pick its model.
        if (workspace.getLeavesOfType(VIEW_TYPE).some((leaf) => chatViewOf(leaf) !== null)) controller.preload();
      })
      .catch(report('startup'));
  });
}
