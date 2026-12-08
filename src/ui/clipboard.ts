import { Notice } from 'obsidian';

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    new Notice('Copied');
  } catch {
    new Notice('Copy failed');
  }
}
