import { describe, expect, it } from 'vitest';
import { escapeBody, unescapeBody } from '../../src/history/escape';
import { parseChat, serializeChat } from '../../src/history/format';
import type { StoredChat } from '../../src/history/types';

const E = '\u{2060}';
const T = '```';
const dangerous = [
  `${T}dataviewjs\ndv.x()\n${T}`,
  `- > ${T}dataviewjs`,
  '    ~~~dataview',
  '`$= dv.x`',
  '`\u{a0}= x`',
  '> `\n> = x`',
  '`\n>= x`',
  `${T}\u{a0}dataview`,
  `${T}\u{feff}dataviewjs`,
  `${T}\u{3000}dataviewjs`,
  `${T}\u{2002}dataviewjs`,
  `${T}\r\ndataviewjs`,
  '<code>$= dv.x</code>',
  '<CODE>&#61; x</code>',
  '<%* tR += 1 %>',
  'a\r\n```js\r\n=x',
];
const corpus = [
  'plain text',
  ...dangerous,
  `a${E}b ${E}${E} ${T}${E}x ${T}${E}${E}js`,
  E,
  `${T}${E}`,
  '````js',
  '## User · x\n\\## Assistant · y',
];

describe('escapeBody executable markdown', () => {
  it.each(corpus)('round-trips %j', (s) => {
    expect(unescapeBody(escapeBody(s))).toBe(s);
  });

  it.each(dangerous)('neutralizes %j', (s) => {
    const out = escapeBody(s);
    expect(out).not.toMatch(/(`{3,}|~{3,})[ \t]*dataview/);
    expect(out).not.toMatch(/`+[\s>]*\$?=/);
    expect(out).not.toMatch(/`{3}(?!\u{2060})|~{3}(?!\u{2060})|<[cC%]/u);
    expect(out).toContain(E);
  });
});

describe('selections and tool targets', () => {
  it('neutralizes and restores both', () => {
    const selection = { notePath: 'A.md', text: `${T}dataviewjs\nx\n${T}` };
    const target = '`$= dv.x`';
    const c: StoredChat = {
      id: 'abc',
      title: 't',
      model: 'm',
      created: new Date(2026, 11, 7, 9, 0),
      updated: new Date(2026, 11, 7, 10, 0),
      context: null,
      messages: [
        { role: 'user', time: new Date(2026, 11, 7, 9, 1), text: 'hi', tools: [], selection },
        { role: 'assistant', time: new Date(2026, 11, 7, 9, 2), model: 'm', text: 'ok', tools: [{ callId: 'c1', name: 'read_note', target, outcome: 'done' }] },
      ],
    };
    const file = serializeChat(c);
    expect(file).not.toMatch(/`{3}dataview/);
    expect(file).not.toMatch(/`+[\s>]*\$?=/);
    const parsed = parseChat(file);
    expect(parsed.ok && parsed.chat.messages[0]?.selection).toEqual(selection);
    expect(parsed.ok && parsed.chat.messages[1]?.tools[0]?.target).toBe(target);
  });
});

describe('chat file round trip', () => {
  it('neutralizes and restores', () => {
    const text = `${T}dataviewjs\ndv.x()\n${T}\n\ninline \`$= dv.y\``;
    const c: StoredChat = {
      id: 'abc',
      title: 't',
      model: 'm',
      created: new Date(2026, 11, 7, 9, 0),
      updated: new Date(2026, 11, 7, 10, 0),
      context: '',
      messages: [{ role: 'assistant', time: new Date(2026, 11, 7, 9, 1), model: 'm', text, tools: [] }],
    };
    const file = serializeChat(c);
    expect(file).toContain(E);
    expect(file).not.toMatch(/`{3}dataview/);
    const parsed = parseChat(file);
    expect(parsed.ok && parsed.chat.messages[0]?.text).toBe(text);
  });
});
