import { describe, expect, it, vi } from 'vitest';
import { createFakeApp } from '../mocks/obsidian';
import { FolderSuggest } from '../../src/ui/folder-suggest';

describe('FolderSuggest', () => {
  it('filters folders and selects', async () => {
    const app = createFakeApp({});
    await app.vault.createFolder('Notes');
    await app.vault.createFolder('Notes/Ideas');
    await app.vault.createFolder('Other');
    const input = document.createElement('input');
    const onSelect = vi.fn();
    const suggest = new FolderSuggest(app, input, onSelect);
    const hits = suggest.getSuggestions('ideas');
    expect(hits.map((f) => f.path)).toEqual(['Notes/Ideas']);
    const first = hits[0];
    if (!first) throw new Error('no suggestion');
    suggest.selectSuggestion(first);
    expect(input.value).toBe('Notes/Ideas');
    expect(onSelect).toHaveBeenCalledWith('Notes/Ideas');
  });
});
