import { restore, unescapeBody } from './escape';
import { readFrontmatter } from './frontmatter';
import type { StoredChat, StoredMessage, StoredTool } from './types';
import { TOOL_NAMES, type ToolName } from '../tools/names';

const USER_HEADING = /^## User · (\d{2}):(\d{2})$/;
const ASSISTANT_HEADING = /^## Assistant · (?:(.+) · )?(\d{2}):(\d{2})$/;
const TOOL_LINE = /^> \[!tool\]- (\S+)(?: (.*))? \((done|applied|rejected|error)\)$/;
const ID_LINE = /^> id: (.*)$/;
const QUOTE_HEAD = /^> \[!quote\] Selection from \[\[(.*)\]\]$/;

const isToolName = (s: string): s is ToolName => (TOOL_NAMES as readonly string[]).includes(s);

interface Section {
  role: 'user' | 'assistant';
  model?: string;
  h: number;
  m: number;
  body: string[];
}

function parseUserBody(lines: string[]): Pick<StoredMessage, 'text' | 'selection'> {
  const head = QUOTE_HEAD.exec(lines[0] ?? '');
  if (!head) return { text: lines.join('\n') };
  let i = 1;
  const quoted: string[] = [];
  while (i < lines.length && (lines[i] ?? '').startsWith('> ')) {
    quoted.push((lines[i] ?? '').slice(2));
    i++;
  }
  if (lines[i] === '') i++;
  return {
    text: lines.slice(i).join('\n'),
    selection: { notePath: `${restore(head[1] ?? '')}.md`, text: restore(quoted.join('\n')) },
  };
}

function parseAssistantBody(lines: string[]): { text: string; tools: StoredTool[] } {
  const tools: StoredTool[] = [];
  let i = 0;
  for (;;) {
    const tool = TOOL_LINE.exec(lines[i] ?? '');
    const id = ID_LINE.exec(lines[i + 1] ?? '');
    const name = tool?.[1] ?? '';
    if (!tool || !id || !isToolName(name)) break;
    const entry: StoredTool = {
      callId: restore(id[1] ?? ''),
      name,
      outcome: tool[3] as StoredTool['outcome'],
    };
    if (tool[2]) entry.target = restore(tool[2]);
    tools.push(entry);
    i += 2;
  }
  if (tools.length > 0 && lines[i] === '') i++;
  return { text: lines.slice(i).join('\n'), tools };
}

function cleanBody(lines: string[]): string[] {
  const start = lines[0] === '' ? 1 : 0;
  const end = lines.length > start && lines[lines.length - 1] === '' ? lines.length - 1 : lines.length;
  return lines.slice(start, end);
}

export function parseChat(
  text: string,
): { ok: true; chat: StoredChat } | { ok: false; error: string } {
  const fm = readFrontmatter(text.replace(/\r\n/g, '\n'));
  if (!fm.ok) return fm;
  const { meta } = fm;
  const preambleLines: string[] = [];
  const created = new Date(meta.created);
  const messages: StoredMessage[] = [];
  let current: Section | null = null;
  let prev = new Date(created.getFullYear(), created.getMonth(), created.getDate());

  const flush = (): void => {
    if (!current) return;
    const time = new Date(prev.getFullYear(), prev.getMonth(), prev.getDate(), current.h, current.m);
    if (time < prev) time.setDate(time.getDate() + 1);
    prev = time;
    const body = cleanBody(current.body);
    if (current.role === 'user') {
      const parsed = parseUserBody(body);
      messages.push({ role: 'user', time, tools: [], ...parsed, text: unescapeBody(parsed.text) });
    } else {
      const parsed = parseAssistantBody(body);
      messages.push({ role: 'assistant', time, model: current.model ?? meta.model, ...parsed, text: unescapeBody(parsed.text) });
    }
    current = null;
  };

  const bodyLines = fm.body.split('\n');
  if (bodyLines[bodyLines.length - 1] === '') bodyLines.pop();
  for (const line of bodyLines) {
    const u = USER_HEADING.exec(line);
    const a = u ? null : ASSISTANT_HEADING.exec(line);
    if (u) {
      flush();
      current = { role: 'user', h: Number(u[1]), m: Number(u[2]), body: [] };
    } else if (a) {
      flush();
      current = { role: 'assistant', model: a[1], h: Number(a[2]), m: Number(a[3]), body: [] };
    } else if (current) current.body.push(line);
    else preambleLines.push(line);
  }
  flush();
  const preamble = preambleLines.join('\n').trim();
  const hasExtra = Object.keys(fm.extra).length > 0 || preamble !== '';

  const ctx = meta.context ? /^\[\[(.*)\]\]$/.exec(meta.context) : null;
  return {
    ok: true,
    chat: {
      id: meta.id,
      title: meta.title,
      model: meta.model,
      created,
      updated: new Date(meta.updated),
      context: ctx ? `${ctx[1] ?? ''}.md` : null,
      messages,
      ...(hasExtra ? { extra: { frontmatter: fm.extra, preamble } } : {}),
    },
  };
}
