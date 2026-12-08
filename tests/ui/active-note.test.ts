import { describe, expect, it } from 'vitest';
import { TFile } from '../mocks/obsidian';
import { eligibleNotePath } from '../../src/ui/active-note';

const asFile = (path: string): Parameters<typeof eligibleNotePath>[0] => new TFile(path) as unknown as Parameters<typeof eligibleNotePath>[0];

describe('eligibleNotePath', () => {
  it('rejects non-markdown files', () => {
    expect(eligibleNotePath(asFile('a.canvas'), 'fxidian-chats')).toBeNull();
    expect(eligibleNotePath(asFile('a.pdf'), 'fxidian-chats')).toBeNull();
  });
  it('rejects notes inside the chat folder', () => {
    expect(eligibleNotePath(asFile('fxidian-chats/x.md'), 'fxidian-chats')).toBeNull();
    expect(eligibleNotePath(asFile('fxidian-chats/x.md'), '/fxidian-chats/')).toBeNull();
  });
  it('accepts markdown outside the chat folder', () => {
    expect(eligibleNotePath(asFile('Projects/a.md'), 'fxidian-chats')).toBe('Projects/a.md');
    expect(eligibleNotePath(asFile('fxidian-chats-old/a.md'), 'fxidian-chats')).toBe('fxidian-chats-old/a.md');
  });
  it('returns null for no file', () => {
    expect(eligibleNotePath(null, 'fxidian-chats')).toBeNull();
  });
});
