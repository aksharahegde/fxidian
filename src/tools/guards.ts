import type { App, TFile } from 'obsidian';

export const CHAT_OFF_LIMITS = 'Chat history files are off limits.';

export function isChatLog(app: App, file: TFile): boolean {
  return app.metadataCache.getFileCache(file)?.frontmatter?.fxidian === 'chat';
}
