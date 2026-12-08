import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from 'obsidian';
import { Composer } from '../../src/ui/composer';
import { FakePort } from './fake-port';

const on = vi.fn(() => ({}));
const offref = vi.fn();
const app = { workspace: { on, offref } } as unknown as App;
const models = [{ id: 'a', label: 'a', supportsTools: true }];
let host: HTMLElement;
beforeEach(() => {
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
  it('Shift+Enter, IME Enter, empty input and double Enter do not send twice', () => {
    const port = ready();
    new Composer(host, app, port);
    input().value = 'x';
    key({ key: 'Enter', shiftKey: true });
    key({ key: 'Enter', isComposing: true });
    expect(port.send).not.toHaveBeenCalled();
    input().value = '   ';
    key({ key: 'Enter' });
    expect(port.send).not.toHaveBeenCalled();
    input().value = 'go';
    key({ key: 'Enter' });
    key({ key: 'Enter' });
    expect(port.send).toHaveBeenCalledTimes(1);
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
    key({ key: 'Escape' });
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
  it('focuses on open, turn end and empty chat load; prefill sets and focuses', () => {
    const port = ready();
    const composer = new Composer(host, app, port);
    expect(document.activeElement).toBe(input());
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
  it('re-measures on css-change and removes listeners on dispose', () => {
    const port = ready();
    const composer = new Composer(host, app, port);
    const before = port.events.count;
    expect(on).toHaveBeenCalledWith('css-change', expect.any(Function));
    composer.dispose();
    expect(offref).toHaveBeenCalled();
    expect(port.events.count).toBeLessThan(before);
    expect(port.events.count).toBe(0);
  });
});
