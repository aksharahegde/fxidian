import type { TFile } from 'obsidian';

export function eligibleNotePath(file: TFile | null, chatFolder: string): string | null {
  if (file?.extension !== 'md') return null;
  const folder = chatFolder.replace(/^\/+|\/+$/g, '');
  if (folder !== '' && file.path.startsWith(folder + '/')) return null;
  return file.path;
}
