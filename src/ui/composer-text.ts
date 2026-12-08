import type { ChatUiState } from './chat-state';
import { noteName } from './dom';

export function composerPlaceholder(s: ChatUiState): string {
  if (s.status === 'disabled') return s.reason ?? 'Message fxidian…';
  if (s.selected === null) return 'No model selected';
  return s.include && s.path !== null ? `Ask about ${noteName(s.path)}…` : 'Message fxidian…';
}
