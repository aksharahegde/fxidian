import { describe, expect, it } from 'vitest';
import { checkNotePath, isInFolder } from '../../src/tools/paths';

const CHAT = 'fxidian-chats';

describe('checkNotePath', () => {
  const rejected: [string, string][] = [
    ['', 'Path must not be empty.'],
    ['/a.md', 'Use a vault-relative path.'],
    ['C:\\a.md', 'Use a vault-relative path.'],
    ['a/../b.md', 'Path must not contain "..".'],
    ['.obsidian/x.md', 'The .obsidian folder is off limits.'],
    ['fxidian-chats/c.md', 'Chat history files are off limits.'],
    ['FXIDIAN-CHATS/c.md', 'Chat history files are off limits.'],
    ['a.txt', 'Only .md notes are supported.'],
  ];

  it.each(rejected)('rejects %j', (raw, error) => {
    expect(checkNotePath(raw, CHAT)).toEqual({ ok: false, error });
  });

  it('normalizes separators and leading ./', () => {
    expect(checkNotePath('./Projects\\a.md', CHAT)).toEqual({ ok: true, path: 'Projects/a.md' });
  });

  it('allows a sibling folder sharing the chat folder prefix', () => {
    expect(checkNotePath('fxidian-chats-old/a.md', CHAT)).toEqual({
      ok: true,
      path: 'fxidian-chats-old/a.md',
    });
  });
});

describe('isInFolder', () => {
  it('is boundary aware and case-insensitive', () => {
    expect(isInFolder('fxidian-chats-old/a.md', CHAT)).toBe(false);
    expect(isInFolder('fxidian-chats/a.md', CHAT)).toBe(true);
    expect(isInFolder('FxIdian-Chats/a.md', CHAT)).toBe(true);
  });
});
