import { describe, expect, it } from 'vitest';
import { ToolCallTracker } from '../../src/chat/tool-tracker';

describe('ToolCallTracker', () => {
  it('binds null ids to the oldest unbound call of that name', () => {
    const t = new ToolCallTracker();
    t.start('a', 'edit_note');
    t.start('b', 'edit_note');
    expect(t.bind('edit_note', null)).toBe('a');
    expect(t.bind('edit_note', null)).toBe('b');
    expect(t.bind('edit_note', null)).toBeNull();
  });

  it('returns a known id as given', () => {
    const t = new ToolCallTracker();
    t.start('a', 'edit_note');
    t.start('b', 'edit_note');
    expect(t.bind('edit_note', 'b')).toBe('b');
    expect(t.bind('edit_note', null)).toBe('a');
  });

  it('never returns a resolved call', () => {
    const t = new ToolCallTracker();
    t.start('a', 'edit_note');
    t.start('b', 'edit_note');
    t.resolve('a');
    expect(t.bind('edit_note', null)).toBe('b');
  });

  it('returns null for an unknown name or unknown id with no candidate', () => {
    const t = new ToolCallTracker();
    t.start('a', 'edit_note');
    expect(t.bind('create_note', null)).toBeNull();
    expect(t.bind('create_note', 'zzz')).toBeNull();
  });

  it('forgets everything on reset', () => {
    const t = new ToolCallTracker();
    t.start('a', 'edit_note');
    t.reset();
    expect(t.bind('edit_note', null)).toBeNull();
  });
});
