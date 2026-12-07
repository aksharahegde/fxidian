import { describe, expect, it } from 'vitest';
import { buildPrompt } from '../src/context';

const base = { activePath: 'N.md', includeNote: true };

describe('buildPrompt', () => {
  it('returns only the user line without the note', () => {
    const out = buildPrompt({ text: 'hi', ctx: { ...base, includeNote: false }, noteContent: 'x', contextTokens: 1000 });
    expect(out).toBe('User: hi');
  });

  it('truncates the note to 60% of context in chars', () => {
    const out = buildPrompt({ text: 'hi', ctx: base, noteContent: 'a'.repeat(10_000), contextTokens: 1000 });
    const header = 'Active note: N.md\n\n';
    expect(out.startsWith(header + 'a'.repeat(2400) + '\n[Note truncated. Use read_note for the rest.]')).toBe(true);
    expect(out.endsWith('\n\nUser: hi')).toBe(true);
  });

  it('keeps a short note intact and quotes selection lines', () => {
    const out = buildPrompt({
      text: 'q',
      ctx: { ...base, selection: { notePath: 'N.md', text: 'l1\nl2' } },
      noteContent: 'body',
      contextTokens: 1000,
    });
    expect(out).toBe('Active note: N.md\n\nbody\n\nSelected text from N.md:\n> l1\n> l2\n\nUser: q');
  });
});
