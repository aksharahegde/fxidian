import { setIcon } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';

export function renderEndLine(
  parent: HTMLElement,
  port: ChatControllerPort,
  showRetry: boolean,
  outcome: 'complete' | 'stopped' | 'error',
  error?: string,
): void {
  if (outcome === 'complete') return;
  const line = parent.createDiv({ cls: outcome === 'error' ? ['fxidian-end-line', 'is-error'] : 'fxidian-end-line' });
  if (outcome === 'stopped') {
    line.setText('Stopped');
    return;
  }
  setIcon(line.createSpan({ cls: 'fxidian-end-icon' }), 'alert-circle');
  line.createSpan({ text: error ?? 'Something went wrong' });
  if (!showRetry) return;
  line.createEl('button', { cls: 'fxidian-retry', text: 'Retry' }).addEventListener('click', () => {
    port.retry().catch((err: unknown) => {
      console.error('fxidian: retry failed', err);
    });
  });
}
