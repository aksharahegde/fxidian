import { describe, expect, it } from 'vitest';
import { buildPrompt, NoteAttachmentTracker, resolvePrompt } from '../src/context';
import { createFakeApp } from './mocks/obsidian';

const base = { activePath: 'N.md', includeNote: true };
const NOTE = Array.from({ length: 40 }, (_, i) => `Line ${String(i)} of the note.`).join('\n');
const request = (...contents: string[]): string => JSON.stringify({ messages: contents.map((content) => ({ role: 'user', content })) });

describe('buildPrompt', () => {
  it('returns only the user line without the note', () => {
    expect(buildPrompt({ text: 'hi', ctx: base, noteBlock: null })).toBe('User: hi');
  });

  it('puts the note first and quotes selection lines', () => {
    const out = buildPrompt({ text: 'q', ctx: { ...base, selection: { notePath: 'N.md', text: 'l1\nl2' } }, noteBlock: 'NOTE' });
    expect(out).toBe('NOTE\n\nSelected text from N.md:\n> l1\n> l2\n\nUser: q');
  });
});

describe('NoteAttachmentTracker', () => {
  const full = `Active note: N.md\n\n${NOTE}`;

  it('sends the whole note on first sight, path change and after reset', () => {
    const tracker = new NoteAttachmentTracker();
    expect(tracker.attach('N.md', NOTE, 8192)).toBe(full);
    expect(tracker.attach('N.md', NOTE, 8192)).toContain('unchanged since last message');
    expect(tracker.attach('B.md', NOTE, 8192)).toBe(`Active note: B.md\n\n${NOTE}`);
    tracker.reset();
    expect(tracker.attach('B.md', NOTE, 8192)).toBe(`Active note: B.md\n\n${NOTE}`);
  });

  it('truncates the note to 40% of context in chars', () => {
    const out = new NoteAttachmentTracker().attach('N.md', 'a'.repeat(10_000), 1000);
    expect(out).toBe(`Active note: N.md\n\n${'a'.repeat(1600)}\n[Note truncated. Use read_note for the rest.]`);
  });

  it('sends only a diff for a small edit, each relative to the last one', () => {
    const tracker = new NoteAttachmentTracker();
    tracker.attach('N.md', NOTE, 8192);
    const once = NOTE.replace('Line 20 of', 'Row 20 of');
    const first = tracker.attach('N.md', once, 8192);
    expect(first).toContain('-Line 20 of the note.\n+Row 20 of the note.');
    expect(first).not.toContain('Line 5 of');
    const second = tracker.attach('N.md', once.replace('Line 5 of', 'Row 5 of'), 8192);
    expect(second).toContain('+Row 5 of the note.');
    expect(second).not.toContain('Row 20');
  });

  it('sends the whole note again after a rewrite', () => {
    const tracker = new NoteAttachmentTracker();
    tracker.attach('N.md', NOTE, 8192);
    const rewritten = NOTE.replaceAll('Line', 'Row');
    expect(tracker.attach('N.md', rewritten, 8192)).toBe(`Active note: N.md\n\n${rewritten}`);
  });

  it('says so when the edit is past the truncated part', () => {
    const tracker = new NoteAttachmentTracker();
    tracker.attach('N.md', 'a'.repeat(10_000), 1000);
    expect(tracker.attach('N.md', 'a'.repeat(10_000) + 'b', 1000)).toContain('edited only past the truncated part');
  });

  it('re-sends the whole note once a request no longer carries every block', () => {
    const tracker = new NoteAttachmentTracker();
    const edited = NOTE.replace('Line 20 of', 'Row 20 of');
    const sent = tracker.attach('N.md', NOTE, 8192);
    const diff = tracker.attach('N.md', edited, 8192);
    tracker.observeRequest(request(`${sent}\n\nUser: a`, `${diff}\n\nUser: b`));
    expect(tracker.attach('N.md', edited, 8192)).toContain('unchanged');
    tracker.observeRequest(request('<compacted>Active note: N.md\n\nLine 0', `${diff}\n\nUser: b`));
    expect(tracker.attach('N.md', edited, 8192)).toBe(`Active note: N.md\n\n${edited}`);
  });

  it('forgets the note when a request cannot be read', () => {
    const tracker = new NoteAttachmentTracker();
    tracker.attach('N.md', NOTE, 8192);
    tracker.observeRequest('not json');
    expect(tracker.attach('N.md', NOTE, 8192)).toBe(full);
  });
});

describe('resolvePrompt', () => {
  it('leaves the note out when the user excluded it', async () => {
    const app = createFakeApp({ 'N.md': 'body' });
    const out = await resolvePrompt(app, 'hi', { ...base, includeNote: false }, 1000, new NoteAttachmentTracker());
    expect(out).toBe('User: hi');
  });

  it('attaches the note, then its edit', async () => {
    const app = createFakeApp({ 'N.md': NOTE });
    const tracker = new NoteAttachmentTracker();
    expect(await resolvePrompt(app, 'q', base, 8192, tracker)).toBe(`Active note: N.md\n\n${NOTE}\n\nUser: q`);
    await app.vault.adapter.write('N.md', NOTE.replace('Line 3 of', 'Row 3 of'));
    const out = await resolvePrompt(app, 'q', base, 8192, tracker);
    expect(out).toContain('+Row 3 of the note.');
    expect(out.length).toBeLessThan(NOTE.length / 2);
  });
});
