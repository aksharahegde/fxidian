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

const MAX_HEIGHT_RATIO = 0.4;

export function fitHeight(input: HTMLTextAreaElement, viewHeight: number): void {
  input.style.height = 'auto';
  const cap = viewHeight > 0 ? viewHeight * MAX_HEIGHT_RATIO : Infinity;
  input.style.height = String(Math.min(input.scrollHeight, cap)) + 'px';
}

export function canTakeFocus(view: HTMLElement | null): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || view?.contains(active) === true;
}
