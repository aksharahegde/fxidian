import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MarkdownRenderer, noticeLog } from '../mocks/obsidian';
import { MessageBlock } from '../../src/ui/message-block';
import type { UiMessage } from '../../src/chat/events';
import { FakePort } from './fake-port';
import { assistant, fakeApp, openLinkText, pillState, trigger } from './message-helpers';

let parent: HTMLElement;
let port: FakePort;
let last = true;
const render = vi.spyOn(MarkdownRenderer, 'render');

beforeEach(() => {
  parent = document.createElement('div');
  port = new FakePort();
  render.mockClear();
  openLinkText.mockClear();
  trigger.mockClear();
  noticeLog.length = 0;
  last = true;
});

const block = (m: UiMessage = assistant(), streaming = true, path = 'a/b.md'): MessageBlock =>
  new MessageBlock(parent, { app: fakeApp(), port, message: m, sourcePath: path, streaming, hoverParent: { hoverPopover: null }, isLast: () => last });

describe('MessageBlock', () => {
  it('labels messages with role, model and time', () => {
    block();
    block({ ...assistant('u'), role: 'user', model: undefined });
    const labels = [...parent.querySelectorAll('.fxidian-message-label')].map((l) => l.textContent);
    expect(labels[0]).toContain('Assistant · qwen3 · 09:05');
    expect(labels[1]).toBe('You · 09:05');
  });

  it('grows a single text node over 100 deltas and renders markdown once on finish', async () => {
    const b = block();
    b.appendText('x');
    const node = parent.querySelector('.fxidian-streaming')?.firstChild;
    for (let i = 0; i < 99; i++) b.appendText('x');
    expect(parent.querySelector('.fxidian-streaming')?.firstChild).toBe(node);
    expect(node?.textContent).toBe('x'.repeat(100));
    expect(render).not.toHaveBeenCalled();
    await b.finish('complete');
    expect(render).not.toHaveBeenCalled();
    expect(parent.querySelector('.markdown-rendered p')?.textContent).toBe('x'.repeat(100));
    expect(parent.querySelector('.fxidian-streaming')).toBeNull();
    expect(parent.querySelector('.markdown-rendered')).not.toBeNull();
  });

  it('orders text, pill, text as they arrive', () => {
    const b = block();
    b.appendText('one');
    b.upsertTool(pillState('a'));
    b.appendText('two');
    const kinds = [...(parent.querySelector('.fxidian-message-body')?.children ?? [])].map((c) => c.className.split(' ')[0]);
    expect(kinds).toEqual(['fxidian-streaming', 'fxidian-pill', 'fxidian-streaming']);
  });

  it('updates pills of the same tool independently by call id', () => {
    const b = block();
    b.upsertTool(pillState('a'));
    b.upsertTool(pillState('b'));
    b.upsertTool(pillState('b', { status: 'rejected' }));
    const status = (id: string): string | null => parent.querySelector(`[data-call-id="${id}"]`)?.getAttribute('data-status') ?? null;
    expect(status('a')).toBe('running');
    expect(status('b')).toBe('rejected');
    expect(parent.querySelectorAll('.fxidian-pill').length).toBe(2);
  });

  it('keeps thinking open during reasoning and collapses on first text or tool', () => {
    const viaText = block(assistant('t1'));
    viaText.appendReasoning('hm');
    const open = (): boolean => parent.querySelector<HTMLDetailsElement>('[data-message-id="t1"] details')?.open ?? true;
    expect(open()).toBe(true);
    viaText.appendText('hi');
    expect(open()).toBe(false);
    const viaTool = block(assistant('t2'));
    viaTool.appendReasoning('hm');
    viaTool.upsertTool(pillState('a'));
    expect(parent.querySelector<HTMLDetailsElement>('[data-message-id="t2"] details')?.open).toBe(false);
  });

  it('renders reasoning segments inline in stream order', () => {
    const b = block(assistant('s1'));
    const body = parent.querySelector('[data-message-id="s1"] .fxidian-message-body');
    const kinds = (): string[] => [...(body?.children ?? [])].map((c) => c.className.split(' ')[0] ?? '');
    b.appendReasoning('a');
    b.upsertTool(pillState('t'));
    b.appendReasoning('b');
    const blocks = parent.querySelectorAll<HTMLDetailsElement>('[data-message-id="s1"] .fxidian-thinking');
    expect(blocks.length).toBe(2);
    expect(blocks[0]?.open).toBe(false);
    expect(blocks[1]?.open).toBe(true);
    b.appendText('done');
    expect(blocks[1]?.open).toBe(false);
    expect(kinds()).toEqual(['fxidian-thinking', 'fxidian-pill', 'fxidian-thinking', 'fxidian-streaming']);
  });

  it('populates stored reasoning parts as collapsed blocks in order', () => {
    block(
      assistant('p1', {
        outcome: 'complete',
        parts: [
          { kind: 'reasoning', text: 'r1' },
          { kind: 'tool', tool: pillState('a', { status: 'done' }) },
          { kind: 'reasoning', text: 'r2' },
          { kind: 'text', text: 'answer' },
        ],
      }),
      false,
    );
    const body = parent.querySelector('[data-message-id="p1"] .fxidian-message-body');
    const kinds = [...(body?.children ?? [])].map((c) => c.className.split(' ')[0]);
    expect(kinds.slice(0, 4)).toEqual(['fxidian-thinking', 'fxidian-pill', 'fxidian-thinking', 'fxidian-md']);
    for (const d of parent.querySelectorAll<HTMLDetailsElement>('.fxidian-thinking')) expect(d.open).toBe(false);
  });

  it('labels replayed reasoning "Thought" and live-rebuilt reasoning "Thinking"', () => {
    const parts: UiMessage['parts'] = [{ kind: 'reasoning', text: 'r' }];
    block(assistant('rp', { parts }), false);
    block(assistant('rs', { parts }), true);
    const label = (id: string): string | null | undefined => parent.querySelector(`[data-message-id="${id}"] summary`)?.textContent;
    expect(label('rp')).toBe('Thought');
    expect(label('rs')).toMatch(/^Thinking/);
  });

  it('copies only text segments, not reasoning', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const b = block();
    b.appendReasoning('secret');
    b.appendText('shown');
    parent.querySelector<HTMLElement>('.fxidian-copy')?.click();
    await vi.waitFor(() => { expect(writeText).toHaveBeenCalledWith('shown'); });
    vi.unstubAllGlobals();
  });

  it('renders Stopped on stop', async () => {
    const b = block();
    await b.finish('stopped');
    expect(parent.querySelector('.fxidian-end-line')?.textContent).toBe('Stopped');
  });

  it('renders the error with a Retry button that calls port.retry', async () => {
    const b = block();
    await b.finish('error', 'Model failed');
    const line = parent.querySelector('.fxidian-end-line.is-error');
    expect(line?.textContent).toContain('Model failed');
    parent.querySelector<HTMLElement>('.fxidian-retry')?.click();
    expect(port.retry).toHaveBeenCalledTimes(1);
  });

  it('hides Retry when the errored message is not the last', async () => {
    last = false;
    await block().finish('error', 'bad');
    expect(parent.querySelector('.fxidian-end-line.is-error')?.textContent).toContain('bad');
    expect(parent.querySelector('.fxidian-retry')).toBeNull();
  });

  it('joins segments with blank lines when copying', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const b = block();
    b.appendText('one');
    b.upsertTool(pillState('a'));
    b.appendText('two');
    parent.querySelector<HTMLElement>('.fxidian-copy')?.click();
    await vi.waitFor(() => { expect(writeText).toHaveBeenCalledWith('one\n\ntwo'); });
    vi.unstubAllGlobals();
  });

  it('renders fences as inert code without calling any Obsidian processor', async () => {
    const b = block();
    b.appendText('```dataviewjs\nx\n```');
    await b.finish('complete');
    expect(render).not.toHaveBeenCalled();
    expect(parent.querySelector('pre > code.language-dataviewjs')?.textContent).toBe('x');
  });

  it('renders loaded messages as markdown immediately, with selection callout', () => {
    const m: UiMessage = {
      ...assistant('u1'),
      role: 'user',
      selection: { notePath: 'n/Note.md', text: 'l1\nl2' },
      parts: [{ kind: 'text', text: 'question' }],
    };
    block(m, false);
    expect(render).not.toHaveBeenCalled();
    const quote = parent.querySelector('blockquote');
    expect(quote?.textContent).toContain('Selection from');
    expect(quote?.querySelector('a.internal-link')?.getAttribute('data-href')).toBe('n/Note');
    expect(parent.querySelectorAll('.markdown-rendered p').length).toBeGreaterThan(0);
  });

  it('opens internal links with the snapshotted path and triggers hover-link', () => {
    const b = block(assistant(), false, 'snap/path.md');
    const a = b.el.createEl('a', { cls: 'internal-link', attr: { 'data-href': 'Target' } });
    a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(openLinkText).toHaveBeenCalledWith('Target', 'snap/path.md', false);
    openLinkText.mockClear();
    const aux = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    a.dispatchEvent(aux);
    expect(aux.defaultPrevented).toBe(true);
    expect(openLinkText).toHaveBeenCalledWith('Target', 'snap/path.md', false);
    openLinkText.mockClear();
    a.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 2 }));
    expect(openLinkText).not.toHaveBeenCalled();
    a.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(trigger).toHaveBeenCalledWith('hover-link', expect.objectContaining({ source: 'fxidian', linktext: 'Target', sourcePath: 'snap/path.md' }));
  });

  it('copies raw markdown and shows a Notice', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const b = block();
    b.appendText('**raw**');
    parent.querySelector<HTMLElement>('.fxidian-copy')?.click();
    await vi.waitFor(() => { expect(noticeLog).toContain('Copied'); });
    expect(writeText).toHaveBeenCalledWith('**raw**');
    vi.unstubAllGlobals();
  });
});
