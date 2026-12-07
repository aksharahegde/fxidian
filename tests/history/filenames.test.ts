import { describe, expect, it } from 'vitest';
import { chatFileName, chatTitle } from '../../src/history/filenames';

describe('chatFileName', () => {
  it('strips forbidden characters and formats local time', () => {
    expect(chatFileName(new Date(2026, 11, 7, 15, 40), 'Fix: [[a]]/b?')).toBe('2026-12-07 1540 Fix ab.md');
  });
  it('collapses whitespace, truncates to 60 and falls back to Chat', () => {
    const d = new Date(2026, 0, 2, 3, 4);
    expect(chatFileName(d, 'a   b\t c')).toBe('2026-01-02 0304 a b c.md');
    expect(chatFileName(d, '???')).toBe('2026-01-02 0304 Chat.md');
    expect(chatFileName(d, 'x'.repeat(80))).toBe('2026-01-02 0304 ' + 'x'.repeat(60) + '.md');
  });
});

describe('chatTitle', () => {
  it('takes the first non-empty line, trimmed, max 60 chars', () => {
    expect(chatTitle('\n  hello world  \nsecond')).toBe('hello world');
    expect(chatTitle('y'.repeat(70))).toBe('y'.repeat(60));
    expect(chatTitle('')).toBe('');
  });
});
