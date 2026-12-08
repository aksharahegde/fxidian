import type { App, WorkspaceLeaf } from 'obsidian';
import { ChatView, VIEW_TYPE } from './ui/chat-view';

export async function activateView(app: App): Promise<WorkspaceLeaf> {
  const { workspace } = app;
  let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(VIEW_TYPE)[0] ?? null;
  if (leaf === null) {
    leaf = workspace.getRightLeaf(false);
    if (leaf === null) throw new Error('No sidebar available for the chat view.');
    await leaf.setViewState({ type: VIEW_TYPE, active: true });
  }
  await workspace.revealLeaf(leaf);
  chatViewOf(leaf)?.focusComposer();
  return leaf;
}

export const chatViewOf = (leaf: WorkspaceLeaf): ChatView | null => (leaf.view instanceof ChatView ? leaf.view : null);

interface SettingsApi {
  open(): unknown;
  openTabById(id: string): unknown;
}

function settingsApi(app: App): SettingsApi | null {
  const api: unknown = Reflect.get(app, 'setting');
  if (typeof api !== 'object' || api === null) return null;
  return typeof Reflect.get(api, 'open') === 'function' && typeof Reflect.get(api, 'openTabById') === 'function'
    ? (api as SettingsApi)
    : null;
}

export function openSettings(app: App, tabId: string): void {
  const api = settingsApi(app);
  if (api === null) return;
  api.open();
  api.openTabById(tabId);
}
