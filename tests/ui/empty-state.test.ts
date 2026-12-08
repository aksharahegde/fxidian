import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EmptyState } from '../../src/ui/empty-state';
import { FakePort, textMessage } from './fake-port';

const models = [{ id: 'a', label: 'a', supportsTools: true }];
let host: HTMLElement;
const prefill = vi.fn();
beforeEach(() => {
  document.body.empty();
  host = document.body.createDiv();
  prefill.mockClear();
});
const el = (): HTMLElement => host.querySelector('.fxidian-empty') as HTMLElement;
const labels = (): (string | null)[] => [...el().querySelectorAll('button')].map((b) => b.textContent);

describe('empty state', () => {
  it('hides after message-added and returns after chat-loaded with none', () => {
    const port = new FakePort();
    new EmptyState(host, port, { prefill });
    expect(el().hidden).toBe(false);
    port.events.emit({ type: 'message-added', message: textMessage('m1', 'user', 'hi') });
    expect(el().hidden).toBe(true);
    port.events.emit({ type: 'chat-loaded', messages: [] });
    expect(el().hidden).toBe(false);
  });
  it('is hidden when the snapshot has messages', () => {
    new EmptyState(host, new FakePort({ messages: [textMessage('m1', 'user', 'hi')] }), { prefill });
    expect(el().hidden).toBe(true);
  });
  it('with a note shows its name, Summarize and Brainstorm', () => {
    const port = new FakePort({ context: { path: 'Projects/plan.md', include: true }, models, selected: 'a' });
    new EmptyState(host, port, { prefill });
    expect(el().textContent).toContain('Ask about plan');
    expect(labels()).toEqual(['Summarize', 'Brainstorm']);
    (el().querySelectorAll('button')[0] as HTMLButtonElement).click();
    expect(port.send).toHaveBeenCalledWith('Summarize this note.');
    (el().querySelectorAll('button')[1] as HTMLButtonElement).click();
    expect(prefill).toHaveBeenCalledWith('Brainstorm ideas for a new note about ');
  });
  it('without a note shows the generic copy and only Brainstorm', () => {
    new EmptyState(host, new FakePort(), { prefill });
    expect(el().textContent).toContain('Ask anything, or open a note to chat about it.');
    expect(labels()).toEqual(['Brainstorm']);
  });
  it('treats an excluded note as no note', () => {
    const port = new FakePort({ context: { path: 'a.md', include: false } });
    new EmptyState(host, port, { prefill });
    expect(el().textContent).toContain('Ask anything, or open a note to chat about it.');
    expect(labels()).toEqual(['Brainstorm']);
    port.events.emit({ type: 'context', context: { path: 'a.md', include: true } });
    expect(labels()).toEqual(['Summarize', 'Brainstorm']);
  });
  it('disables buttons when blocked and Summarize while generating', () => {
    const port = new FakePort({ context: { path: 'a.md', include: true }, models, selected: 'a' });
    new EmptyState(host, port, { prefill });
    const disabled = (): boolean[] => [...el().querySelectorAll('button')].map((b) => b.disabled);
    expect(disabled()).toEqual([false, false]);
    port.events.emit({ type: 'status', status: 'generating' });
    expect(disabled()).toEqual([true, false]);
    port.events.emit({ type: 'status', status: 'disabled', reason: 'down' });
    expect(disabled()).toEqual([true, true]);
    port.events.emit({ type: 'status', status: 'idle' });
    port.events.emit({ type: 'models', models: [], selected: null });
    expect(disabled()).toEqual([true, true]);
  });
  it('updates on context events and removes listeners on dispose', () => {
    const port = new FakePort();
    const state = new EmptyState(host, port, { prefill });
    port.events.emit({ type: 'context', context: { path: 'a.md', include: true } });
    expect(labels()).toEqual(['Summarize', 'Brainstorm']);
    state.dispose();
    expect(port.events.count).toBe(0);
  });
});
