import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App, TFile } from 'obsidian';
import { createFakeApp } from '../mocks/obsidian';
import { VaultChatStore } from '../../src/history/store';
import { parseSettings } from '../../src/settings';
import type { StoredChat } from '../../src/history/types';

const PLUGIN = '.obsidian/plugins/fxidian';
const CHATS = 'fxidian-chats';
const BYTES = new Uint8Array([1, 2, 3]);

function chat(id: string, updated: Date, text = 'hi'): StoredChat {
  return {
    id,
    title: 'Chat ' + id,
    model: 'llama3',
    created: new Date(2026, 11, 7, 9, 0),
    updated,
    context: null,
    messages: [{ role: 'user', time: new Date(2026, 11, 7, 9, 1), text, tools: [] }],
  };
}

const at = (h: number): Date => new Date(2026, 11, 7, h, 0);
let app: App;
let store: VaultChatStore;
const md = (): TFile[] => app.vault.getMarkdownFiles();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at(12));
  app = createFakeApp({});
  store = new VaultChatStore(app, () => parseSettings({}), PLUGIN);
});
afterEach(() => vi.useRealTimers());

describe('save/load', () => {
  it('round-trips and updates the same file on second save', async () => {
    await store.save(chat('a1', at(10)));
    expect((await store.load('a1')).messages[0]?.text).toBe('hi');
    await store.save(chat('a1', at(11), 'changed'));
    expect(md()).toHaveLength(1);
    expect(md()[0]?.path.startsWith(CHATS + '/')).toBe(true);
    expect((await store.load('a1')).messages[0]?.text).toBe('changed');
  });

  it('keeps hand edits through load and save', async () => {
    await store.save({
      ...chat('a1', at(10)),
      extra: { frontmatter: { aliases: ['Mine'], tags: ['work'] }, preamble: 'Note to self.' },
    });
    const loaded = await store.load('a1');
    await store.save({ ...loaded, updated: at(11) });
    const text = await app.vault.adapter.read(md()[0]?.path ?? '');
    expect(text).toContain('aliases:');
    expect(text).toContain('Note to self.');
    expect(text).toContain('- work');
    expect(text).toContain('- fxidian-chat');
  });

  it('appends -2 on file name collision', async () => {
    await store.save({ ...chat('a1', at(10)), title: 'same' });
    await store.save({ ...chat('a2', at(10)), title: 'same' });
    expect(md().map((f) => f.name).sort()).toEqual(['2026-12-07 0900 same-2.md', '2026-12-07 0900 same.md']);
  });

  it('follows a renamed file by id', async () => {
    await store.save(chat('a1', at(10)));
    const file = md()[0] as TFile;
    await app.vault.rename(file, 'Archive/old.md');
    expect((await store.load('a1')).id).toBe('a1');
    await store.save(chat('a1', at(11), 'moved'));
    expect(md().map((f) => f.path)).toEqual(['Archive/old.md']);
    expect((await store.load('a1')).messages[0]?.text).toBe('moved');
    expect((await store.list())[0]?.path).toBe('Archive/old.md');
  });

  it('rejects loading an unknown id', async () => {
    await expect(store.load('nope')).rejects.toThrow('Chat not found');
  });
});

describe('list', () => {
  it('includes broken chat files as unreadable, sorted by updated desc', async () => {
    await store.save(chat('a1', at(10)));
    await store.save(chat('a2', at(11)));
    await app.vault.create('Elsewhere/Broken.md', '---\nfxidian: chat\nid: bad\n---\ngarbage');
    await app.vault.create('Other.md', '# not a chat');
    const list = await store.list();
    expect(list.map((s) => s.id)).toEqual(expect.arrayContaining(['a1', 'a2', 'bad']));
    expect(list).toHaveLength(3);
    const broken = list.find((s) => s.id === 'bad');
    expect(broken).toMatchObject({ readable: false, title: 'Broken' });
    const readable = list.filter((s) => s.readable).map((s) => s.id);
    expect(readable).toEqual(['a2', 'a1']);
  });
});

describe('seedFor and sidecars', () => {
  it('returns a checkpoint when the sidecar is fresh', async () => {
    await store.save(chat('a1', at(10)));
    await store.writeCheckpoint('a1', BYTES);
    const seed = await store.seedFor('a1');
    expect(seed.kind).toBe('checkpoint');
    if (seed.kind === 'checkpoint') {
      expect([...seed.bytes]).toEqual([1, 2, 3]);
      expect(seed.fallback).toHaveLength(1);
    }
  });

  it('returns a transcript when the sidecar is older than updated', async () => {
    await store.save(chat('a1', at(10)));
    await store.writeCheckpoint('a1', BYTES);
    vi.setSystemTime(at(13));
    await store.save(chat('a1', at(13), 'newer'));
    const seed = await store.seedFor('a1');
    expect(seed.kind).toBe('transcript');
  });

  it('returns a transcript when there is no sidecar', async () => {
    await store.save(chat('a1', at(10)));
    expect((await store.seedFor('a1')).kind).toBe('transcript');
  });

  it('pruneOrphans removes only sidecars without chats', async () => {
    await store.save(chat('a1', at(10)));
    await store.writeCheckpoint('a1', BYTES);
    await store.writeCheckpoint('gone', BYTES);
    expect(await store.pruneOrphans()).toBe(1);
    expect(await app.vault.adapter.exists(`${PLUGIN}/checkpoints/a1.bin`)).toBe(true);
    expect(await app.vault.adapter.exists(`${PLUGIN}/checkpoints/gone.bin`)).toBe(false);
  });

  it('remove trashes the chat and deletes the sidecar', async () => {
    await store.save(chat('a1', at(10)));
    await store.writeCheckpoint('a1', BYTES);
    await store.remove('a1');
    expect(md()).toHaveLength(0);
    expect(await app.vault.adapter.exists(`${PLUGIN}/checkpoints/a1.bin`)).toBe(false);
  });

  it('keeps the sidecar of a chat moved to another folder', async () => {
    await store.save(chat('a1', at(10)));
    await store.writeCheckpoint('a1', BYTES);
    await app.vault.rename(md()[0] as TFile, 'Archive/old.md');
    expect(await store.pruneOrphans()).toBe(0);
    expect(await app.vault.adapter.exists(`${PLUGIN}/checkpoints/a1.bin`)).toBe(true);
  });

  it('treats a numeric frontmatter id as its string form', async () => {
    await app.vault.create('Archive/n.md', '---\nfxidian: chat\nid: 123\n---\nbody');
    await store.writeCheckpoint('123', BYTES);
    expect(await store.pruneOrphans()).toBe(0);
    expect((await store.list())[0]?.id).toBe('123');
    await store.remove('123');
    expect(md()).toHaveLength(0);
    expect(await app.vault.adapter.exists(`${PLUGIN}/checkpoints/123.bin`)).toBe(false);
  });

  it('removes an unreadable chat by its listed path id', async () => {
    await app.vault.create('Elsewhere/Broken.md', '---\nfxidian: chat\n---\ngarbage');
    const [entry] = await store.list();
    expect(entry).toMatchObject({ id: 'Elsewhere/Broken.md', readable: false });
    await store.remove('Elsewhere/Broken.md');
    expect(md()).toHaveLength(0);
  });

  it('rejects unsafe ids for sidecars', async () => {
    await expect(store.writeCheckpoint('../x', BYTES)).rejects.toThrow('Invalid chat id');
  });
});
