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
    ['././.obsidian/x.md', 'The .obsidian folder is off limits.'],
    ['././fxidian-chats/c.md', 'Chat history files are off limits.'],
    ['.OBSIDIAN/x.md', 'The .obsidian folder is off limits.'],
    ['fxidian-chats./c.md', 'Path segments must not end with a dot or space.'],
    ['fxidian-chats /c.md', 'Path segments must not end with a dot or space.'],
    ['./C:/x.md', 'Use a vault-relative path.'],
    ['a/b:c.md', 'Use a vault-relative path.'],
    ['.hidden/a.md', 'Hidden files and folders are off limits.'],
    ['a/.b.md', 'Hidden files and folders are off limits.'],
  ];

  it.each(rejected)('rejects %j', (raw, error) => {
    expect(checkNotePath(raw, CHAT)).toEqual({ ok: false, error });
  });

  it('normalizes separators and leading ./', () => {
    expect(checkNotePath('./Projects\\a.md', CHAT)).toEqual({ ok: true, path: 'Projects/a.md' });
  });

  it('rejects a custom config dir', () => {
    expect(checkNotePath('.config-alt/x.md', CHAT, '.config-alt')).toEqual({
      ok: false,
      error: 'The .obsidian folder is off limits.',
    });
  });

  it('returns the NFC canonical path', () => {
    const nfd = 'cafe' + String.fromCharCode(0x301) + '.md';
    const result = checkNotePath(nfd, CHAT);
    expect(result).toEqual({ ok: true, path: nfd.normalize('NFC') });
    expect(result.ok && result.path.length).toBe(7);
  });

  it('collapses dot and empty segments', () => {
    expect(checkNotePath('a/./b.md', CHAT)).toEqual({ ok: true, path: 'a/b.md' });
    expect(checkNotePath('a//b.md', CHAT)).toEqual({ ok: true, path: 'a/b.md' });
  });

  it('matches a chat folder setting with surrounding spaces', () => {
    expect(checkNotePath('fxidian-chats/c.md', ' fxidian-chats ')).toEqual({
      ok: false,
      error: 'Chat history files are off limits.',
    });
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
