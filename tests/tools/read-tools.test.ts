import { describe, expect, it } from 'vitest';
import { createFakeApp, TFile } from '../mocks/obsidian';
import { parseSettings } from '../../src/settings';
import { TurnRef } from '../../src/tools/turn';
import { ApprovalChannel } from '../../src/approval/channel';
import { readTools } from '../../src/tools/read-tools';

function setup(files: Record<string, string>) {
  const app = createFakeApp(files);
  const turn = new TurnRef();
  const tools = readTools({
    app,
    approver: { confirm: () => Promise.resolve({ approved: true, autoApplyRest: false }) },
    settings: () => parseSettings({}),
    turn,
    reporter: new ApprovalChannel(),
  });
  const run = (name: string, input: unknown): Promise<unknown> => {
    const tool = tools.find((t) => t.name === name);
    if (!tool) throw new Error('missing tool');
    return tool.execute(input, { signal: new AbortController().signal, executionId: 'e' });
  };
  return { app, turn, run };
}

describe('read tools', () => {
  it('get_active_note follows the turn path, not the workspace', async () => {
    const { app, turn, run } = setup({ 'A.md': 'aaa', 'B.md': 'bbb' });
    app.workspace.getActiveFile = () => new TFile('B.md') as never;
    turn.current = { activePath: 'A.md' };
    expect(await run('get_active_note', {})).toEqual({ path: 'A.md', content: 'aaa' });
    turn.current = null;
    expect(await run('get_active_note', {})).toEqual({ path: null, content: '' });
  });

  it('read_note guards chat folder and caps content', async () => {
    const { run } = setup({ 'fxidian-chats/x.md': 'secret', 'Big.md': 'z'.repeat(30_000) });
    expect(await run('read_note', { path: 'fxidian-chats/x.md' })).toEqual({
      error: 'Chat history files are off limits.',
    });
    const big = (await run('read_note', { path: 'Big.md' })) as { content: string; truncated: boolean };
    expect(big.content).toHaveLength(20_000);
    expect(big.truncated).toBe(true);
    expect(await run('read_note', { path: 'Nope.md' })).toEqual({ error: 'Note not found: Nope.md' });
    expect(await run('read_note', {})).toHaveProperty('error');
  });

  it('read_note and search_notes skip chat logs outside the chat folder', async () => {
    const { run } = setup({
      'Archive/old.md': '---\nfxidian: chat\nid: x\n---\n# roadmap',
      'Roadmap.md': 'x',
    });
    expect(await run('read_note', { path: 'Archive/old.md' })).toEqual({ error: 'Chat history files are off limits.' });
    expect(await run('get_active_note', {})).toEqual({ path: null, content: '' });
    const out = (await run('search_notes', { query: 'roadmap' })) as { results: { path: string }[] };
    expect(out.results.map((r) => r.path)).toEqual(['Roadmap.md']);
  });

  it('search_notes sums scores across words and reads frontmatter tags', async () => {
    const { run } = setup({
      'Project plan.md': '# Launch\nbody',
      'Other.md': '---\ntags: [launch, q4]\n---\nbody',
      'Unrelated.md': 'nothing',
    });
    const both = (await run('search_notes', { query: 'plan launch' })) as { results: { path: string }[] };
    expect(both.results.map((r) => r.path)).toEqual(['Project plan.md', 'Other.md']);
    const tag = (await run('search_notes', { query: '#q4' })) as { results: { path: string }[] };
    expect(tag.results.map((r) => r.path)).toEqual(['Other.md']);
  });

  it('search_notes scores title, heading and tag, excluding chats', async () => {
    const { run } = setup({
      'Roadmap.md': 'x',
      'A.md': '# Road ahead\n',
      'B.md': 'text #road',
      'fxidian-chats/road.md': '# road',
    });
    const out = (await run('search_notes', { query: 'road' })) as { results: { path: string }[] };
    expect(out.results.map((r) => r.path)).toEqual(['Roadmap.md', 'A.md', 'B.md']);
  });
});
