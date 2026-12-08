import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountHeader } from '../../src/ui/header';
import { FakePort } from './fake-port';

const models = [
  { id: 'a', label: 'a', supportsTools: true },
  { id: 'b', label: 'b (no tools)', supportsTools: false },
];
let host: HTMLElement;
beforeEach(() => {
  document.body.empty();
  host = document.body.createDiv();
});
const select = (): HTMLSelectElement => host.querySelector('select') as HTMLSelectElement;
const button = (label: string): HTMLButtonElement => host.querySelector(`[aria-label="${label}"]`) as HTMLButtonElement;

describe('header', () => {
  it('disables controls while generating and re-enables on idle', () => {
    const port = new FakePort({ models, selected: 'a' });
    mountHeader(host, port, () => undefined);
    expect([select().disabled, button('Chat history').disabled, button('New chat').disabled]).toEqual([false, false, false]);
    port.events.emit({ type: 'status', status: 'generating' });
    expect([select().disabled, button('Chat history').disabled, button('New chat').disabled]).toEqual([true, true, true]);
    port.events.emit({ type: 'status', status: 'idle' });
    expect([select().disabled, button('Chat history').disabled, button('New chat').disabled]).toEqual([false, false, false]);
  });
  it('starts with controls disabled when opened while generating', () => {
    const port = new FakePort({ models, selected: 'a', status: 'generating' });
    mountHeader(host, port, () => undefined);
    expect([select().disabled, button('Chat history').disabled, button('New chat').disabled]).toEqual([true, true, true]);
  });
  it('logs port failures instead of swallowing them', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const port = new FakePort({ models, selected: 'a' });
    const err = new Error('boom');
    port.newChat.mockRejectedValueOnce(err);
    mountHeader(host, port, () => undefined);
    button('New chat').click();
    await Promise.resolve();
    await Promise.resolve();
    expect(spy).toHaveBeenCalledWith('fxidian:', err);
    spy.mockRestore();
  });
  it('does not rebuild options on status events', () => {
    const port = new FakePort({ models, selected: 'a' });
    mountHeader(host, port, () => undefined);
    const before = select().options[0];
    port.events.emit({ type: 'status', status: 'generating' });
    expect(select().options[0]).toBe(before);
  });
  it('labels no-tools models and selects the current one', () => {
    const port = new FakePort({ models, selected: 'b' });
    mountHeader(host, port, () => undefined);
    const labels = [...select().options].map((o) => o.textContent);
    expect(labels).toEqual(['a', 'b (no tools)']);
    expect(select().value).toBe('b');
  });
  it('shows loading, then empty, then models', () => {
    const port = new FakePort();
    mountHeader(host, port, () => undefined);
    expect(select().options[0]?.textContent).toBe('Loading models…');
    expect(select().disabled).toBe(true);
    port.events.emit({ type: 'models', models: [], selected: null });
    expect(select().options[0]?.textContent).toBe('No models found');
    port.events.emit({ type: 'models', models, selected: 'a' });
    expect(select().options.length).toBe(2);
    expect(select().disabled).toBe(false);
  });
  it('calls port actions and renders the model hint', () => {
    const port = new FakePort({ models, selected: 'a' });
    let opened = 0;
    mountHeader(host, port, () => (opened += 1));
    button('Chat history').click();
    button('New chat').click();
    select().value = 'b';
    select().dispatchEvent(new Event('change'));
    expect(opened).toBe(1);
    expect(port.newChat).toHaveBeenCalledOnce();
    expect(port.setModel).toHaveBeenCalledWith('b');
    port.events.emit({ type: 'model-hint', text: 'No tools here' });
    const hint = host.querySelector('.fxidian-muted') as HTMLElement;
    expect(hint.textContent).toBe('No tools here');
    expect(hint.hidden).toBe(false);
    port.events.emit({ type: 'model-hint', text: null });
    expect(hint.hidden).toBe(true);
  });
  it('uses icon-button accessibility attributes', () => {
    mountHeader(host, new FakePort(), () => undefined);
    const b = button('Chat history');
    expect(b.classList.contains('clickable-icon')).toBe(true);
    expect(b.dataset.tooltip).toBe('Chat history');
    expect(b.dataset.icon).toBe('history');
  });
});
