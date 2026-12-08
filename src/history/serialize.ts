import { escapeBody, neutralize } from './escape';
import { buildFrontmatter } from './frontmatter';
import type { StoredChat, StoredMessage } from './types';

const stripMd = (p: string): string => p.replace(/\.md$/, '');
const pad = (n: number): string => String(n).padStart(2, '0');
const clock = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function userBody(m: StoredMessage): string {
  const text = escapeBody(m.text);
  if (!m.selection) return text;
  const quoted = neutralize(m.selection.text).split('\n').map((l) => `> ${l}`);
  const head = `> [!quote] Selection from [[${neutralize(stripMd(m.selection.notePath))}]]`;
  return `${[head, ...quoted].join('\n')}\n\n${text}`;
}

function assistantBody(m: StoredMessage): string {
  const text = escapeBody(m.text);
  if (m.tools.length === 0) return text;
  const callouts = m.tools.flatMap((t) => {
    const target = t.target ? ` ${neutralize(t.target.replace(/\s+/g, ' '))}` : '';
    return [`> [!tool]- ${t.name}${target} (${t.outcome})`, `> id: ${neutralize(t.callId)}`];
  });
  return `${callouts.join('\n')}\n\n${text}`;
}

export function serializeChat(chat: StoredChat): string {
  const head = buildFrontmatter(
    {
      id: chat.id,
      title: chat.title,
      model: chat.model,
      created: chat.created.toISOString(),
      updated: chat.updated.toISOString(),
      context: chat.context === null ? null : `[[${stripMd(chat.context)}]]`,
    },
    chat.extra?.frontmatter,
  );
  const preamble = chat.extra?.preamble.trim() ?? '';
  const sections = chat.messages.map((m) => {
    const heading =
      m.role === 'user'
        ? `## User · ${clock(m.time)}`
        : `## Assistant · ${m.model ?? chat.model} · ${clock(m.time)}`;
    const body = m.role === 'user' ? userBody(m) : assistantBody(m);
    return `${heading}\n\n${body}\n\n`;
  });
  return `${head}\n${preamble === '' ? '' : preamble + '\n\n'}${sections.join('')}`;
}
