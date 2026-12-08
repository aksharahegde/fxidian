import { describe, expect, it } from 'vitest';
import { buildPrompt, NoteAttachmentTracker, resolvePrompt } from '../src/context';
import { createFakeApp } from './mocks/obsidian';

const base = { activePath: 'N.md', includeNote: true };

describe('buildPrompt', () => {
  it('returns only the user line without the note', () => {
    const out = buildPrompt({ text: 'hi', ctx: { ...base, includeNote: false }, noteContent: 'x', contextTokens: 1000 });
    expect(out).toBe('User: hi');
  });

  it('truncates the note to 40% of context in chars', () => {
    const out = buildPrompt({ text: 'hi', ctx: base, noteContent: 'a'.repeat(10_000), contextTokens: 1000 });
    const header = 'Active note: N.md\n\n';
    expect(out.startsWith(header + 'a'.repeat(1600) + '\n[Note truncated. Use read_note for the rest.]')).toBe(true);
    expect(out.endsWith('\n\nUser: hi')).toBe(true);
  });

  it('omits the note block when unchanged', () => {
    const out = buildPrompt({ text: 'again', ctx: base, noteContent: 'body', contextTokens: 1000, noteUnchanged: true });
    expect(out).toBe('Active note: N.md (unchanged since last message)\n\nUser: again');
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

describe('NoteAttachmentTracker', () => {
  it('reports change on first sight, path change, content change and after reset', () => {
    const tracker = new NoteAttachmentTracker();
    expect(tracker.changed('A.md', 'one')).toBe(true);
    expect(tracker.changed('A.md', 'one')).toBe(false);
    expect(tracker.changed('A.md', 'two')).toBe(true);
    expect(tracker.changed('B.md', 'two')).toBe(true);
    expect(tracker.changed('B.md', 'two')).toBe(false);
    tracker.reset();
    expect(tracker.changed('B.md', 'two')).toBe(true);
  });
});

describe('resolvePrompt', () => {
  it('attaches the note once, then again after an edit or a reset', async () => {
    const app = createFakeApp({ 'N.md': 'body' });
    const tracker = new NoteAttachmentTracker();
    const first = await resolvePrompt(app, 'q', base, 1000, tracker);
    expect(first).toContain('Active note: N.md\n\nbody');
    const second = await resolvePrompt(app, 'q', base, 1000, tracker);
    expect(second).toBe('Active note: N.md (unchanged since last message)\n\nUser: q');
    await app.vault.adapter.write('N.md', 'edited');
    expect(await resolvePrompt(app, 'q', base, 1000, tracker)).toContain('edited');
    tracker.reset();
    expect(await resolvePrompt(app, 'q', base, 1000, tracker)).toContain('Active note: N.md\n\nedited');
  });
});
