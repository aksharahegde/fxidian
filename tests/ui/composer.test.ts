import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from 'obsidian';
import { Composer } from '../../src/ui/composer';
import { FakePort, textMessage } from './fake-port';

const ref = {};
const on = vi.fn<(name: string, fn: () => void) => object>(() => ref);
const offref = vi.fn();
const app = { workspace: { on, offref } } as unknown as App;
const models = [{ id: 'a', label: 'a', supportsTools: true }];
let host: HTMLElement;
beforeEach(() => {
  on.mockClear();
  offref.mockClear();
  document.body.empty();
  host = document.body.createDiv();
});
const input = (): HTMLTextAreaElement => host.querySelector('textarea') as HTMLTextAreaElement;
const send = (): HTMLButtonElement => host.querySelector('button.mod-cta') as HTMLButtonElement;
const key = (init: KeyboardEventInit): void => {
  input().dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
};
const ready = (over = {}): FakePort => new FakePort({ models, selected: 'a', ...over });

describe('composer', () => {
  it('Enter sends trimmed text and clears the field', () => {
    const port = ready();
    new Composer(host, app, port);
    input().value = '  hello  ';
    key({ key: 'Enter' });
    expect(port.send).toHaveBeenCalledExactlyOnceWith('hello');
    expect(input().value).toBe('');
  });
  it('Shift+Enter, IME Enter and empty input do not send', () => {
    const port = ready();
    new Composer(host, app, port);
    input().value = 'x';
    key({ key: 'Enter', shiftKey: true });
    key({ key: 'Enter', isComposing: true });
    expect(port.send).not.toHaveBeenCalled();
    input().value = '   ';
    key({ key: 'Enter' });
    expect(port.send).not.toHaveBeenCalled();
  });
  it('a second Enter with new text while the first send is pending keeps the new text', () => {
    const port = ready();
    port.send.mockReturnValue(new Promise<void>(() => undefined));
    new Composer(host, app, port);
    input().value = 'first';
    key({ key: 'Enter' });
    input().value = 'second';
    key({ key: 'Enter' });
    send().click();
    expect(port.send).toHaveBeenCalledExactlyOnceWith('first');
    expect(input().value).toBe('second');
  });
  it('status events do not clear the pending guard', () => {
    const port = ready();
    port.send.mockReturnValue(new Promise<void>(() => undefined));
    new Composer(host, app, port);
    input().value = 'first';
    key({ key: 'Enter' });
    port.events.emit({ type: 'status', status: 'idle' });
    input().value = 'second';
    key({ key: 'Enter' });
    expect(port.send).toHaveBeenCalledExactlyOnceWith('first');
    expect(input().value).toBe('second');
  });
  it('restores the text when send resolves without the message being accepted', async () => {
    const port = ready();
    new Composer(host, app, port);
    input().value = 'lost';
    key({ key: 'Enter' });
    expect(input().value).toBe('');
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(input().value).toBe('lost');
  });
  it('restores and logs when send rejects, and keeps text typed meanwhile', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const port = ready();
    port.send.mockRejectedValueOnce(new Error('boom'));
    new Composer(host, app, port);
    input().value = 'lost';
    key({ key: 'Enter' });
    input().value = 'typed';
    await vi.waitFor(() => {
      expect(input().value).toBe('lost\ntyped');
    });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
  it('does not restore once the user message was added', async () => {
    const port = ready();
    port.send.mockImplementation(() => {
      port.events.emit({ type: 'message-added', message: textMessage('u1', 'user', 'kept') });
      return Promise.resolve();
    });
    new Composer(host, app, port);
    input().value = 'kept';
    key({ key: 'Enter' });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(input().value).toBe('');
  });
  it('does not send while generating', () => {
    const port = ready({ status: 'generating' });
    new Composer(host, app, port);
    input().value = 'x';
    key({ key: 'Enter' });
    expect(port.send).not.toHaveBeenCalled();
  });
  it('Esc while generating stops; button toggles send and square', () => {
    const port = ready();
    new Composer(host, app, port);
    expect([send().dataset.icon, send().getAttribute('aria-label')]).toEqual(['send', 'Send']);
    key({ key: 'Escape' });
    expect(port.stop).not.toHaveBeenCalled();
    port.events.emit({ type: 'status', status: 'generating' });
    expect([send().dataset.icon, send().getAttribute('aria-label')]).toEqual(['square', 'Stop']);
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    input().dispatchEvent(esc);
    expect(esc.defaultPrevented).toBe(true);
    send().click();
    expect(port.stop).toHaveBeenCalledTimes(2);
    port.events.emit({ type: 'status', status: 'idle' });
    expect(send().dataset.icon).toBe('send');
  });
  it('disabled status disables the textarea and shows the reason', () => {
    const port = ready();
    new Composer(host, app, port);
    port.events.emit({ type: 'status', status: 'disabled', reason: 'Ollama is down' });
    expect(input().disabled).toBe(true);
    expect(input().placeholder).toBe('Ollama is down');
    expect(send().disabled).toBe(true);
  });
  it('disabled without a reason and no model use separate placeholders', () => {
    const port = ready();
    new Composer(host, app, port);
    port.events.emit({ type: 'status', status: 'disabled' });
    expect(input().placeholder).toBe('Message fxidian…');
    port.events.emit({ type: 'status', status: 'idle' });
    port.events.emit({ type: 'models', models: [], selected: null });
    expect(input().disabled).toBe(true);
    expect(input().placeholder).toBe('No model selected');
  });
  it('keeps Stop enabled while generating even if the model disappears', () => {
    const port = ready({ status: 'generating' });
    new Composer(host, app, port);
    port.events.emit({ type: 'models', models: [], selected: null });
    expect(send().disabled).toBe(false);
  });
  it('placeholder follows the note and include state', () => {
    const port = ready({ context: { path: 'Projects/plan.md', include: true } });
    new Composer(host, app, port);
    expect(input().placeholder).toBe('Ask about plan…');
    port.events.emit({ type: 'context', context: { path: 'Projects/plan.md', include: false } });
    expect(input().placeholder).toBe('Message fxidian…');
  });
  it('renders the first two selection lines and removes it', () => {
    const port = ready({ selection: { notePath: 'a.md', text: 'one\ntwo\nthree' } });
    new Composer(host, app, port);
    const box = host.querySelector('.fxidian-attachment') as HTMLElement;
    expect(box.hidden).toBe(false);
    expect(box.textContent).toBe('one\ntwo');
    (box.querySelector('[aria-label="Remove selection"]') as HTMLButtonElement).click();
    expect(port.attachSelection).toHaveBeenCalledWith(null);
    port.events.emit({ type: 'selection', selection: null });
    expect(box.hidden).toBe(true);
  });
  it('caps a long selection preview', () => {
    const port = ready({ selection: { notePath: 'a.md', text: 'x'.repeat(1000) } });
    new Composer(host, app, port);
    expect(host.querySelector('.fxidian-attachment-text')?.textContent).toBe('x'.repeat(300) + '…');
  });
  it('does not focus on construction; focus() and prefill do', () => {
    const outside = document.body.createEl('input');
    outside.focus();
    const composer = new Composer(host, app, ready());
    expect(document.activeElement).toBe(outside);
    composer.focus();
    expect(document.activeElement).toBe(input());
  });
  it('focuses on turn end and empty chat load when focus is free; prefill sets and focuses', () => {
    const port = ready();
    const composer = new Composer(host, app, port);
    input().blur();
    port.events.emit({ type: 'turn-ended', messageId: 'm', outcome: 'complete' });
    expect(document.activeElement).toBe(input());
    input().blur();
    port.events.emit({ type: 'chat-loaded', messages: [] });
    expect(document.activeElement).toBe(input());
    input().blur();
    composer.prefill('Brainstorm ');
    expect(input().value).toBe('Brainstorm ');
    expect(document.activeElement).toBe(input());
  });
  it('does not steal focus from elsewhere on turn end or empty load', () => {
    const port = ready();
    const other = document.body.createEl('input');
    new Composer(host, app, port);
    other.focus();
    port.events.emit({ type: 'turn-ended', messageId: 'm', outcome: 'complete' });
    port.events.emit({ type: 'chat-loaded', messages: [] });
    expect(document.activeElement).toBe(other);
  });
  it('auto-grows to scrollHeight under the cap and to 40% of the view height over it', () => {
    new Composer(host, app, ready());
    const grow = on.mock.calls[0]?.[1] as () => void;
    Object.defineProperty(host, 'clientHeight', { configurable: true, value: 500 });
    Object.defineProperty(input(), 'scrollHeight', { configurable: true, value: 120 });
    grow();
    expect(input().style.height).toBe('120px');
    Object.defineProperty(input(), 'scrollHeight', { configurable: true, value: 900 });
    grow();
    expect(input().style.height).toBe('200px');
  });
  it('removes the css-change ref and listeners on dispose', () => {
    const port = ready();
    const composer = new Composer(host, app, port);
    expect(on).toHaveBeenCalledWith('css-change', expect.any(Function));
    composer.dispose();
    expect(offref).toHaveBeenCalledWith(ref);
    expect(port.events.count).toBe(0);
  });
});
