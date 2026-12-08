import { Notice, type App, type Editor, type Plugin, type TFile } from 'obsidian';
import type { ChatController } from './chat/controller';
import { HistoryModal } from './history/history-modal';
import type { ChatStore } from './history/types';
import { activateView, chatViewOf } from './plugin-view';
import type { PluginData } from './plugin-data';
import { eligibleNotePath } from './ui/active-note';
import { logError } from './ui/dom';
import { BRAINSTORM_PREFILL } from './ui/empty-state';

export interface CommandDeps {
  app: App;
  controller: Pick<ChatController, 'newChat' | 'loadChat' | 'attachSelection' | 'chatId' | 'snapshot'>;
  store: ChatStore;
  data: Pick<PluginData, 'settings'>;
}

const run = (task: Promise<unknown>): void => {
  task.catch(logError);
};

function whenIdle(controller: CommandDeps['controller'], task: () => Promise<unknown>): void {
  if (controller.snapshot().status === 'generating') {
    new Notice('Stop the current reply first.');
    return;
  }
  run(task());
}

export async function openChatFile(app: App, path: string): Promise<void> {
  const file = app.vault.getFileByPath(path);
  if (file === null) {
    new Notice('Chat file not found.');
    return;
  }
  await app.workspace.getLeaf('tab').openFile(file);
}

export function openHistoryModal(deps: CommandDeps): void {
  const { app, controller, store } = deps;
  new HistoryModal(
    app,
    store,
    (id) => { whenIdle(controller, () => activateView(app).then(() => controller.loadChat(id))); },
    (path) => { run(openChatFile(app, path)); },
    (id) => { if (controller.chatId === id) run(controller.newChat()); },
  ).open();
}

export async function askAboutSelection(deps: CommandDeps, editor: Pick<Editor, 'getSelection'>, file: TFile | null): Promise<void> {
  const text = editor.getSelection();
  if (text.trim() === '') {
    new Notice('Select some text first.');
    return;
  }
  const notePath = eligibleNotePath(file, deps.data.settings.chatFolder);
  if (notePath === null) {
    new Notice('Open a regular note to ask about its selection.');
    return;
  }
  deps.controller.attachSelection({ notePath, text });
  await activateView(deps.app);
}

async function openChatFileForCurrent(deps: CommandDeps): Promise<void> {
  await activateView(deps.app);
  const summary = (await deps.store.list()).find((s) => s.id === deps.controller.chatId);
  if (summary === undefined) {
    new Notice('No saved chat yet.');
    return;
  }
  await openChatFile(deps.app, summary.path);
}

async function brainstorm(app: App): Promise<void> {
  chatViewOf(await activateView(app))?.prefillComposer(BRAINSTORM_PREFILL);
}

export function registerCommands(plugin: Plugin, deps: CommandDeps): void {
  const { app, controller } = deps;
  plugin.addCommand({ id: 'open-chat', name: 'Open chat', callback: () => { run(activateView(app)); } });
  plugin.addCommand({
    id: 'new-chat',
    name: 'New chat',
    callback: () => { whenIdle(controller, () => activateView(app).then(() => controller.newChat())); },
  });
  plugin.addCommand({
    id: 'ask-about-selection',
    name: 'Ask about selection',
    editorCallback: (editor, ctx) => { run(askAboutSelection(deps, editor, ctx.file)); },
  });
  plugin.addCommand({ id: 'brainstorm-note', name: 'Brainstorm new note', callback: () => { run(brainstorm(app)); } });
  plugin.addCommand({
    id: 'open-history',
    name: 'Open chat history',
    callback: () => { run(activateView(app).then(() => { openHistoryModal(deps); })); },
  });
  plugin.addCommand({ id: 'open-chat-file', name: 'Open chat file', callback: () => { run(openChatFileForCurrent(deps)); } });
}
