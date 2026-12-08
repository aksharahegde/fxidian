import { isBlocked, type ChatUiState } from './chat-state';
import { noteName } from './dom';

export function composerPlaceholder(s: ChatUiState): string {
  if (s.status === 'disabled') return s.reason ?? 'Message fxidian…';
  if (s.selected === null) return 'No model selected';
  return s.include && s.path !== null && !isBlocked(s) ? `Ask about ${noteName(s.path)}…` : 'Message fxidian…';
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
