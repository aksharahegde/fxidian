import { setIcon, setTooltip } from 'obsidian';

export interface Part {
  dispose(): void;
}

export function iconButton(parent: HTMLElement, icon: string, label: string, onClick: () => void): HTMLButtonElement {
  const button = parent.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': label } });
  setIcon(button, icon);
  setTooltip(button, label);
  button.addEventListener('click', onClick);
  return button;
}

export function mutedLine(parent: HTMLElement, text: string): HTMLElement {
  return parent.createDiv({ cls: 'fxidian-muted', text });
}
