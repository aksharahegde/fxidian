import { describe, expect, it } from 'vitest';
import { createFakeApp } from '../mocks/obsidian';
import { SessionApprover } from '../../src/approval/approver';
import type { Approver, ApprovalRequest } from '../../src/approval/approver';
import type { ToolOutcomeEvent, ToolOutcomeReporter } from '../../src/approval/channel';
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
  const events: ToolOutcomeEvent[] = [];
  const reporter: ToolOutcomeReporter = { report: (e) => events.push(e) };
  const tools = writeTools({ app, approver, settings: () => parseSettings({}), turn, reporter });
  const run = (name: string, input: unknown): Promise<unknown> => {
    const tool = tools.find((t) => t.name === name);
    if (!tool) throw new Error('missing tool');
    return tool.execute(input, { signal: new AbortController().signal, executionId: 'call-1' });
  };
  const read = (path: string): Promise<string> => app.vault.adapter.read(path);
  return { app, turn, run, seen, read, events };
}

function setupSession(files: Record<string, string>, beforeCommit: () => Promise<void> = () => Promise.resolve()) {
  const app = createFakeApp(files);
  const events: ToolOutcomeEvent[] = [];
  const reporter: ToolOutcomeReporter = { report: (e) => events.push(e) };
  const approver = new SessionApprover(
    async () => {
      await beforeCommit();
      return { approved: true, autoApplyRest: false };
    },
    () => false,
    (req) => {
      reporter.report({ callId: req.callId, name: req.tool, outcome: 'awaiting-approval' });
    },
  );
  const tools = writeTools({ app, approver, settings: () => parseSettings({}), turn: new TurnRef(), reporter });
  const run = (name: string, input: unknown): Promise<unknown> => {
    const tool = tools.find((t) => t.name === name);
    if (!tool) throw new Error('missing tool');
    return tool.execute(input, { signal: new AbortController().signal, executionId: 'call-1' });
  };
  return { app, run, events };
}

const edit = { edits: [{ find: 'old', replace: 'new' }] };

describe('edit_note', () => {
  it('returns rejected and leaves the file when declined', async () => {
    const { run, seen, read } = setup({ 'A.md': 'old' }, () => Promise.resolve(false));
    expect(await run('edit_note', { path: 'A.md', ...edit })).toEqual({ rejected: true });
    expect(await read('A.md')).toBe('old');
    expect(seen[0]?.callId).toBe('call-1');
  });

  it('reports rejected with the call id', async () => {
    const { run, events } = setup({ 'A.md': 'old' }, () => Promise.resolve(false));
    await run('edit_note', { path: 'A.md', ...edit });
    expect(events).toEqual([{ callId: 'call-1', name: 'edit_note', outcome: 'rejected' }]);
  });

  it('reports awaiting-approval then applied via SessionApprover', async () => {
    const app = createFakeApp({ 'A.md': 'old' });
    const events: ToolOutcomeEvent[] = [];
    const reporter: ToolOutcomeReporter = { report: (e) => events.push(e) };
    const approver = new SessionApprover(
      () => Promise.resolve({ approved: true, autoApplyRest: false }),
      () => false,
      (req) => {
        reporter.report({ callId: req.callId, name: req.tool, outcome: 'awaiting-approval' });
      },
    );
    const tools = writeTools({ app, approver, settings: () => parseSettings({}), turn: new TurnRef(), reporter });
    await tools[0]?.execute({ path: 'A.md', ...edit }, { signal: new AbortController().signal, executionId: 'call-9' });
    expect(events.map((e) => e.outcome)).toEqual(['awaiting-approval', 'applied']);
    expect(events.every((e) => e.callId === 'call-9')).toBe(true);
  });

  it('reports only applied when auto-apply skips the modal', async () => {
    const app = createFakeApp({ 'A.md': 'old' });
    const events: ToolOutcomeEvent[] = [];
    const reporter: ToolOutcomeReporter = { report: (e) => events.push(e) };
    const approver = new SessionApprover(
      () => Promise.resolve({ approved: false, autoApplyRest: false }),
      () => true,
      (req) => {
        reporter.report({ callId: req.callId, name: req.tool, outcome: 'awaiting-approval' });
      },
    );
    const tools = writeTools({ app, approver, settings: () => parseSettings({}), turn: new TurnRef(), reporter });
    await tools[0]?.execute({ path: 'A.md', ...edit }, { signal: new AbortController().signal, executionId: 'call-9' });
    expect(events.map((e) => e.outcome)).toEqual(['applied']);
  });

  it('applies approved edits', async () => {
    const { run, read } = setup({ 'A.md': 'old' });
    expect(await run('edit_note', { path: 'A.md', ...edit })).toEqual({ ok: true, path: 'A.md' });
    expect(await read('A.md')).toBe('new');
  });

  it('reports failed after approval when the note changed', async () => {
    const { app, run, events } = setupSession({ 'A.md': 'old' }, async () => {
      await app.vault.adapter.write('A.md', 'user version');
    });
    await run('edit_note', { path: 'A.md', ...edit });
    expect(events.map((e) => e.outcome)).toEqual(['awaiting-approval', 'failed']);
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
  it('reports failed when creation throws after approval', async () => {
    const { app, run, events } = setupSession({});
    app.vault.create = () => Promise.reject(new Error('disk full'));
    expect(await run('create_note', { path: 'Idea.md', content: 'hi' })).toEqual({ error: 'disk full' });
    expect(events.map((e) => e.outcome)).toEqual(['awaiting-approval', 'failed']);
  });

  it('reports applied and succeeds when the file is created but opening it throws', async () => {
    const { app, run, read, events } = setup({});
    app.workspace.getLeaf = (() => ({ openFile: () => Promise.reject(new Error('no leaf')) })) as unknown as typeof app.workspace.getLeaf;
    expect(await run('create_note', { path: 'Idea.md', content: 'hi' })).toEqual({
      ok: true,
      path: 'Brainstorm/Idea.md',
      note: 'Created, but could not open the note.',
    });
    expect(events.map((e) => e.outcome)).toEqual(['applied']);
    expect(await read('Brainstorm/Idea.md')).toBe('hi');
  });

  it('places bare names in the brainstorm folder and refuses duplicates', async () => {
    const { app, run, read, events } = setup({});
    expect(await run('create_note', { path: 'Idea.md', content: 'hi' })).toEqual({ ok: true, path: 'Brainstorm/Idea.md' });
    expect(events).toEqual([{ callId: 'call-1', name: 'create_note', outcome: 'applied' }]);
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
    const { run, seen, events } = setup({}, () => Promise.resolve(false));
    expect(await run('create_note', { path: 'fxidian-chats/a.md', content: 'x' })).toHaveProperty('error');
    expect(seen).toHaveLength(0);
    expect(await run('create_note', { path: 'N/a.md', content: 'x' })).toEqual({ rejected: true });
    expect(events).toEqual([{ callId: 'call-1', name: 'create_note', outcome: 'rejected' }]);
    expect(seen[0]).toMatchObject({ tool: 'create_note', before: '', after: 'x', path: 'N/a.md' });
  });
});
