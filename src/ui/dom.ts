import { setIcon, setTooltip, type Component } from 'obsidian';

export const logError = (err: unknown): void => {
  console.error('fxidian:', err);
};

export const fileName = (path: string): string => path.split('/').pop() ?? path;

export const noteName = (path: string): string => fileName(path).replace(/\.md$/, '');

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

export function mountComponent(owner: Component, child: Component & Part): Part {
  owner.addChild(child);
  return {
    dispose: () => {
      child.dispose();
      owner.removeChild(child);
    },
  };
}
