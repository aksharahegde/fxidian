import { setIcon, setTooltip, type App } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import type { ContextState } from '../chat/events';
import { iconButton, type Part } from './dom';

const basename = (path: string): string => (path.split('/').pop() ?? path).replace(/\.md$/, '');

export function mountContextChip(parent: HTMLElement, app: App, port: ChatControllerPort): Part {
  const root = parent.createDiv({ cls: 'fxidian-chip' });
  const icon = root.createSpan({ cls: 'fxidian-chip-icon' });
  setIcon(icon, 'file-text');
  const name = root.createEl('button', { cls: 'fxidian-chip-name' });
  let context: ContextState = port.snapshot().context;

  const toggle = iconButton(root, 'eye', 'Exclude note', () => {
    port.setIncludeNote(!context.include);
  });
  name.addEventListener('click', () => {
    if (context.path !== null) void app.workspace.openLinkText(context.path, '', false);
  });

  const render = (): void => {
    const { path, include } = context;
    name.setText(path === null ? 'No note' : basename(path));
    name.disabled = path === null;
    setTooltip(name, path ?? 'No note');
    root.toggleClass('is-excluded', path !== null && !include);
    toggle.disabled = path === null;
    const label = include ? 'Exclude note' : 'Include note';
    setIcon(toggle, include ? 'eye' : 'eye-off');
    setTooltip(toggle, label);
    toggle.setAttribute('aria-label', label);
  };
  render();

  const off = port.events.on('context', (e) => {
    context = e.context;
    render();
  });
  return {
    dispose: () => {
      off();
      root.remove();
    },
  };
}
