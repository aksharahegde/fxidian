import type { UiMessage } from '../chat/events';

const pad = (n: number): string => String(n).padStart(2, '0');

export function labelOf(m: UiMessage): string {
  const time = `${pad(m.createdAt.getHours())}:${pad(m.createdAt.getMinutes())}`;
  if (m.role === 'user') return `You · ${time}`;
  return m.model ? `Assistant · ${m.model} · ${time}` : `Assistant · ${time}`;
}

export function selectionCallout(notePath: string, text: string): string {
  const quoted = text.split('\n').map((l) => `> ${l}`);
  return [`> [!quote] Selection from [[${notePath.replace(/\.md$/, '')}]]`, ...quoted].join('\n');
}
