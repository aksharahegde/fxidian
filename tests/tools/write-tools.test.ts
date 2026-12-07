import { describe, expect, it } from 'vitest';
import { createFakeApp } from '../mocks/obsidian';
import type { Approver, ApprovalRequest } from '../../src/approval/approver';
import { parseSettings } from '../../src/settings';
import { TurnRef } from '../../src/tools/turn';
import { writeTools } from '../../src/tools/write-tools';

function setup(files: Record<string, string>, confirm?: (req: ApprovalRequest) => Promise<boolean>) {
  const app = createFakeApp(files);
  const turn = new TurnRef();
  const seen: ApprovalRequest[] = [];
  const approver: Approver = {
    confirm: async (req) => {
      seen.push(req);
      return { approved: confirm ? await confirm(req) : true, autoApplyRest: false };
    },
  };
  const tools = writeTools({ app, approver, settings: () => parseSettings({}), turn });
  const run = (name: string, input: unknown): Promise<unknown> => {
    const tool = tools.find((t) => t.name === name);
    if (!tool) throw new Error('missing tool');
    return tool.execute(input, { signal: new AbortController().signal, executionId: 'call-1' });
  };
  const read = (path: string): Promise<string> => app.vault.adapter.read(path);
  return { app, turn, run, seen, read };
}

const edit = { edits: [{ find: 'old', replace: 'new' }] };

describe('edit_note', () => {
  it('returns rejected and leaves the file when declined', async () => {
    const { run, seen, read } = setup({ 'A.md': 'old' }, () => Promise.resolve(false));
    expect(await run('edit_note', { path: 'A.md', ...edit })).toEqual({ rejected: true });
    expect(await read('A.md')).toBe('old');
    expect(seen[0]?.callId).toBe('call-1');
  });

  it('applies approved edits', async () => {
    const { run, read } = setup({ 'A.md': 'old' });
    expect(await run('edit_note', { path: 'A.md', ...edit })).toEqual({ ok: true, path: 'A.md' });
    expect(await read('A.md')).toBe('new');
  });

  it('detects a change made while waiting for approval', async () => {
    const { app, run, read } = setup({ 'A.md': 'old' }, async () => {
      await app.vault.adapter.write('A.md', 'user version');
      return true;
    });
    const result = await run('edit_note', { path: 'A.md', ...edit });
    expect(result).toEqual({ error: 'The note changed while waiting for approval. Read it again and retry.' });
    expect(await read('A.md')).toBe('user version');
  });

  it('defaults to the active note path', async () => {
    const { turn, run, read } = setup({ 'A.md': 'old', 'B.md': 'old' });
    turn.current = { activePath: 'B.md' };
    expect(await run('edit_note', edit)).toEqual({ ok: true, path: 'B.md' });
    expect(await read('B.md')).toBe('new');
    expect(await read('A.md')).toBe('old');
  });

  it('rejects chat logs stored outside the chat folder', async () => {
    const { run, seen } = setup({ 'Archive/old.md': '---\nfxidian: chat\nid: x\n---\nold' });
    expect(await run('edit_note', { path: 'Archive/old.md', ...edit })).toEqual({
      error: 'Chat history files are off limits.',
    });
    expect(seen).toHaveLength(0);
  });

  it('reports edit and guard errors without asking approval', async () => {
    const { run, seen } = setup({ 'A.md': 'old', 'fxidian-chats/c.md': 'x' });
    expect(await run('edit_note', { path: 'A.md', edits: [{ find: 'zzz', replace: '' }] })).toEqual({
      error: 'Edit 1: text not found.',
    });
    expect(await run('edit_note', { path: 'fxidian-chats/c.md', ...edit })).toHaveProperty('error');
    expect(await run('edit_note', edit)).toHaveProperty('error');
    expect(seen).toHaveLength(0);
  });
});

describe('create_note', () => {
  it('places bare names in the brainstorm folder and refuses duplicates', async () => {
    const { app, run, read } = setup({});
    expect(await run('create_note', { path: 'Idea.md', content: 'hi' })).toEqual({ ok: true, path: 'Brainstorm/Idea.md' });
    expect(await read('Brainstorm/Idea.md')).toBe('hi');
    const ws = app.workspace as unknown as { activeFile: unknown; openCalls: { path: string; state: unknown }[] };
    expect(ws.openCalls).toEqual([{ path: 'Brainstorm/Idea.md', state: { active: false } }]);
    expect(ws.activeFile).toBeNull();
    expect(app.vault.getAbstractFileByPath('Brainstorm')).not.toBeNull();
    expect(await run('create_note', { path: 'Idea.md', content: 'again' })).toEqual({
      error: 'A note already exists at Brainstorm/Idea.md.',
    });
  });

  it('applies the path guard and honors rejection', async () => {
    const { run, seen } = setup({}, () => Promise.resolve(false));
    expect(await run('create_note', { path: 'fxidian-chats/a.md', content: 'x' })).toHaveProperty('error');
    expect(seen).toHaveLength(0);
    expect(await run('create_note', { path: 'N/a.md', content: 'x' })).toEqual({ rejected: true });
    expect(seen[0]).toMatchObject({ tool: 'create_note', before: '', after: 'x', path: 'N/a.md' });
  });
});
