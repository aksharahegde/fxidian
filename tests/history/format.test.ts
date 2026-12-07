import { describe, expect, it } from 'vitest';
import { escapeBody, unescapeBody } from '../../src/history/escape';
import { parseChat, serializeChat } from '../../src/history/format';
import type { StoredChat, StoredMessage } from '../../src/history/types';

const at = (day: number, h: number, m: number): Date => new Date(2026, 11, day, h, m);

function msg(partial: Partial<StoredMessage> & Pick<StoredMessage, 'role' | 'time' | 'text'>): StoredMessage {
  return { tools: [], ...partial };
}

function chat(messages: StoredMessage[], created = at(7, 9, 0)): StoredChat {
  return {
    id: 'abc-123',
    title: 'Plan: "ideas" #1',
    model: 'llama3',
    created,
    updated: at(7, 10, 0),
    context: 'Projects/fxidian.md',
    messages,
  };
}

describe('serializeChat/parseChat', () => {
  it('round-trips users, assistants, tools, selection and unicode', () => {
    const c = chat([
      msg({ role: 'user', time: at(7, 9, 1), text: 'Hello 😀 café\n\nline 2', selection: { notePath: 'A/B.md', text: 'one\n\nthree' } }),
      msg({
        role: 'assistant',
        time: at(7, 9, 2),
        model: 'qwen3',
        text: 'Done → ok',
        tools: [
          { callId: 'c1', name: 'read_note', target: 'My Notes/x y.md', outcome: 'done' },
          { callId: 'c2', name: 'get_active_note', outcome: 'error' },
        ],
      }),
      msg({ role: 'user', time: at(7, 9, 3), text: 'More' }),
      msg({ role: 'assistant', time: at(7, 9, 4), model: 'llama3', text: 'Sure' }),
    ]);
    const parsed = parseChat(serializeChat(c));
    expect(parsed).toEqual({ ok: true, chat: c });
  });

  it('preserves extra frontmatter, user tags and preamble', () => {
    const original = [
      '---',
      'fxidian: chat',
      'id: abc-123',
      'title: T',
      'model: llama3',
      'created: 2026-12-07T03:30:00.000Z',
      'updated: 2026-12-07T04:30:00.000Z',
      'context: null',
      'aliases: [Plan chat]',
      'tags: [work, fxidian-chat, q4]',
      'cssclasses: wide',
      '---',
      '',
      'My hand-written intro.',
      '',
      'Second paragraph.',
      '',
      '## User · 09:01',
      '',
      'hi',
      '',
      '',
    ].join('\n');
    const parsed = parseChat(original);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.chat.extra?.preamble).toBe('My hand-written intro.\n\nSecond paragraph.');
    expect(parsed.chat.extra?.frontmatter).toEqual({
      aliases: ['Plan chat'],
      cssclasses: 'wide',
      tags: ['work', 'fxidian-chat', 'q4'],
    });
    const again = serializeChat({ ...parsed.chat, messages: [...parsed.chat.messages] });
    const reparsed = parseChat(again);
    expect(reparsed).toEqual({ ok: true, chat: parsed.chat });
    expect(again).toContain('aliases:');
    expect(again).toContain('My hand-written intro.\n\nSecond paragraph.\n\n## User');
    expect(again.indexOf('tags:')).toBeLessThan(again.indexOf('aliases:'));
  });

  it('adds the chat tag once and appends it after user tags', () => {
    const base = chat([]);
    const out = serializeChat({ ...base, extra: { frontmatter: { tags: ['a', 'fxidian-chat', 'a'] }, preamble: '' } });
    expect(out).toMatch(/tags:\n {2}- a\n {2}- fxidian-chat\n/);
    const added = serializeChat({ ...base, extra: { frontmatter: { tags: ['b'] }, preamble: '' } });
    expect(added).toMatch(/tags:\n {2}- b\n {2}- fxidian-chat\n/);
  });

  it('round-trips bodies that look like headings', () => {
    const texts = ['## User · 12:00', '\\## Assistant · m · 1:00', '\\\\## User · x', 'a\n## User · 12:00\nb\n\n'];
    const c = chat(
      texts.flatMap((text, i) => [
        msg({ role: 'user', time: at(7, 9, i), text }),
        msg({ role: 'assistant', time: at(7, 9, i), model: 'llama3', text }),
      ]),
    );
    const parsed = parseChat(serializeChat(c));
    expect(parsed.ok && parsed.chat.messages).toHaveLength(8);
    expect(parsed).toEqual({ ok: true, chat: c });
  });

  it('parses legacy assistant heading with frontmatter model', () => {
    const text = serializeChat(chat([msg({ role: 'assistant', time: at(7, 15, 40), model: 'llama3', text: 'hi' })]));
    const legacy = text.replace('## Assistant · llama3 · 15:40', '## Assistant · 15:40');
    const parsed = parseChat(legacy);
    expect(parsed.ok && parsed.chat.messages[0]?.model).toBe('llama3');
    expect(parsed.ok && parsed.chat.messages[0]?.text).toBe('hi');
  });

  it('rolls dates over midnight', () => {
    const c = chat(
      [
        msg({ role: 'user', time: at(7, 23, 50), text: 'a' }),
        msg({ role: 'user', time: at(8, 0, 10), text: 'b' }),
        msg({ role: 'user', time: at(8, 0, 20), text: 'c' }),
      ],
      at(7, 23, 0),
    );
    const parsed = parseChat(serializeChat(c));
    expect(parsed.ok && parsed.chat.messages.map((m) => m.time.getDate())).toEqual([7, 8, 8]);
  });

  it('serializes expected frontmatter and null context', () => {
    const out = serializeChat({ ...chat([]), context: null });
    expect(out).toContain('fxidian: chat');
    expect(out).toContain('context: null');
    expect(out).toContain('fxidian-chat');
    const parsed = parseChat(out);
    expect(parsed.ok && parsed.chat.context).toBeNull();
  });

  it('rejects missing id and wrong marker', () => {
    const base = serializeChat(chat([]));
    const noId = parseChat(base.replace('id: abc-123\n', ''));
    expect(noId.ok).toBe(false);
    expect(!noId.ok && noId.error).toContain('id');
    const note = parseChat(base.replace('fxidian: chat', 'fxidian: note'));
    expect(note.ok).toBe(false);
    expect(!note.ok && note.error).toContain('fxidian');
  });

  it('yields zero messages for a body with no headings', () => {
    const parsed = parseChat(serializeChat(chat([])) + 'just notes\n');
    expect(parsed.ok && parsed.chat.messages).toHaveLength(0);
  });
});

describe('callout-like text and CRLF', () => {
  it('round-trips text that looks like callouts', () => {
    const quote = '> [!quote] Selection from [[A]]\n> x\n\nhi';
    const tool = '\\> [!tool]- read_note a.md (done)\n> id: z\n\nbody';
    const c = chat([
      msg({ role: 'user', time: at(7, 9, 1), text: quote }),
      msg({ role: 'user', time: at(7, 9, 2), text: quote, selection: { notePath: 'B.md', text: 's' } }),
      msg({ role: 'assistant', time: at(7, 9, 3), model: 'llama3', text: tool.slice(1) }),
      msg({ role: 'assistant', time: at(7, 9, 4), model: 'llama3', text: tool, tools: [{ callId: 'c', name: 'read_note', outcome: 'done' }] }),
    ]);
    expect(parseChat(serializeChat(c))).toEqual({ ok: true, chat: c });
  });

  it('keeps an unrecognized callout as verbatim text and is stable', () => {
    const raw = serializeChat(chat([msg({ role: 'assistant', time: at(7, 9, 1), model: 'llama3', text: 'hi' })])).replace(
      '\n\nhi',
      '\n\n> [!tool]- gone_tool x (done)\n> id: z\n\nhi',
    );
    const first = parseChat(raw);
    expect(first.ok && first.chat.messages[0]?.text).toBe('> [!tool]- gone_tool x (done)\n> id: z\n\nhi');
    expect(first.ok && first.chat.messages[0]?.tools).toEqual([]);
    expect(parseChat(serializeChat(first.ok ? first.chat : chat([])))).toEqual(first);
  });

  it('parses CRLF files', () => {
    const c = chat([
      msg({ role: 'user', time: at(7, 9, 1), text: 'a\nb' }),
      msg({ role: 'assistant', time: at(7, 9, 2), model: 'llama3', text: 'c' }),
    ]);
    const parsed = parseChat(serializeChat(c).replace(/\n/g, '\r\n'));
    expect(parsed).toEqual({ ok: true, chat: c });
  });
});

describe('escape', () => {
  it('escapes and unescapes symmetrically', () => {
    const s = '## User · a\n\\## Assistant · b\nplain';
    expect(escapeBody(s)).toBe('\\## User · a\n\\\\## Assistant · b\nplain');
    expect(unescapeBody(escapeBody(s))).toBe(s);
  });
});
