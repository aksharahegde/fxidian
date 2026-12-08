import { describe, expect, it, vi } from 'vitest';
import type { Plugin, TFile, WorkspaceLeaf } from 'obsidian';
import type { ChatController } from '../src/chat/controller';
import type { PluginData } from '../src/plugin-data';
import { wireStartup } from '../src/plugin-startup';
import { parseSettings } from '../src/settings';
import { TFile as MockFile } from './mocks/fake-app';

const file = (path: string): TFile => new MockFile(path) as unknown as TFile;
const leaf = (f: TFile | null, type = 'markdown'): WorkspaceLeaf =>
  ({ view: { file: f, getViewType: () => type } }) as unknown as WorkspaceLeaf;

function setup() {
  const handlers = new Map<string, () => void>();
  const state = { active: null as TFile | null, leaves: [] as WorkspaceLeaf[] };
  const setActiveNote = vi.fn<(path: string | null) => void>();
  const workspace = {
    on: (name: string, fn: () => void) => { handlers.set(name, fn); return {}; },
    getActiveFile: () => state.active,
    getLeavesOfType: () => state.leaves,
    onLayoutReady: () => undefined,
  };
  const plugin = {
    app: { workspace, metadataCache: { on: () => ({}) } },
    registerEvent: () => undefined,
  } as unknown as Plugin;
  wireStartup({
    plugin,
    data: { settings: parseSettings({}) } as unknown as PluginData,
    controller: { setActiveNote } as unknown as ChatController,
    store: { pruneOrphans: () => Promise.resolve(0) },
  });
  const fire = (): void => { handlers.get('active-leaf-change')?.(); };
  return { state, setActiveNote, fire };
}

describe('active note sync', () => {
  const note = file('Note.md');

  it('sets the active markdown note', () => {
    const t = setup();
    t.state.active = note;
    t.state.leaves = [leaf(note)];
    t.fire();
    expect(t.setActiveNote).toHaveBeenLastCalledWith('Note.md');
  });

  it.each([
    ['a PDF', file('Doc.pdf')],
    ['a chat folder file', file('fxidian-chats/chat.md')],
    ['the fxidian view (no file)', null],
  ])('keeps the last note when %s becomes active', (_label, other) => {
    const t = setup();
    t.state.active = note;
    t.state.leaves = [leaf(note)];
    t.fire();
    t.state.active = other;
    t.fire();
    expect(t.setActiveNote.mock.calls.map((c) => c[0])).toEqual(['Note.md']);
  });

  it('clears the note once no eligible markdown leaf remains', () => {
    const t = setup();
    t.state.active = note;
    t.state.leaves = [leaf(note)];
    t.fire();
    t.state.active = null;
    t.state.leaves = [leaf(file('fxidian-chats/chat.md'))];
    t.fire();
    expect(t.setActiveNote).toHaveBeenLastCalledWith(null);
  });
});
