import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MarkdownRenderer } from '../mocks/obsidian';
import { MessageList } from '../../src/ui/message-list';
import { FakePort, textMessage } from './fake-port';
import { assistant, fakeApp, pillState } from './message-helpers';

const render = vi.spyOn(MarkdownRenderer, 'render');
let parent: HTMLElement;
let port: FakePort;

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => { cb(); return 1; });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  render.mockClear();
  parent = document.createElement('div');
  port = new FakePort();
});

const list = (path = 'p.md'): MessageList => new MessageList(parent, fakeApp(), port, () => path, { hoverPopover: null });

describe('MessageList', () => {
  it('streams an added assistant message and renders markdown on turn-ended with the send-time path', () => {
    let path = 'send.md';
    const l = new MessageList(parent, fakeApp(), port, () => path, { hoverPopover: null });
    port.events.emit({ type: 'message-added', message: assistant('m1') });
    path = 'drifted.md';
    for (let i = 0; i < 100; i++) port.events.emit({ type: 'text-delta', messageId: 'm1', delta: 'a' });
    expect(render).not.toHaveBeenCalled();
    port.events.emit({ type: 'turn-ended', messageId: 'm1', outcome: 'complete' });
    expect(render).not.toHaveBeenCalled();
    expect(parent.querySelector('.markdown-rendered p')?.textContent).toBe('a'.repeat(100));
    expect(parent.querySelector('.fxidian-streaming')).toBeNull();
    l.dispose();
  });

  it('routes tool and reasoning events to the keyed block', () => {
    list();
    port.events.emit({ type: 'message-added', message: assistant('m1') });
    port.events.emit({ type: 'reasoning-delta', messageId: 'm1', delta: 'think' });
    port.events.emit({ type: 'tool', messageId: 'm1', tool: pillState('a') });
    expect(parent.querySelectorAll('[data-message-id="m1"] .fxidian-pill').length).toBe(1);
    expect(parent.querySelector('[data-message-id="m1"] details')).not.toBeNull();
  });

  it('replaces blocks on chat-loaded with rendered markdown', () => {
    list();
    port.events.emit({ type: 'chat-loaded', messages: [textMessage('x', 'user', 'hi'), textMessage('y', 'assistant', 'yo')] });
    expect(parent.querySelectorAll('.fxidian-message-block').length).toBe(2);
    expect(render).not.toHaveBeenCalled();
    expect(parent.querySelectorAll('.markdown-rendered').length).toBe(2);
    port.events.emit({ type: 'chat-loaded', messages: [] });
    expect(parent.querySelectorAll('.fxidian-message-block').length).toBe(0);
  });

  it('removes Retry from the previous last message when a new one is added', async () => {
    list();
    port.events.emit({ type: 'message-added', message: assistant('m1') });
    port.events.emit({ type: 'turn-ended', messageId: 'm1', outcome: 'error', error: 'bad' });
    await vi.waitFor(() => { expect(parent.querySelector('.fxidian-retry')).not.toBeNull(); });
    port.events.emit({ type: 'message-added', message: assistant('m2') });
    expect(parent.querySelector('.fxidian-retry')).toBeNull();
    expect(parent.querySelector('.fxidian-end-line.is-error')).not.toBeNull();
  });

  it('removes listeners on dispose', () => {
    const l = list();
    expect(port.events.count).toBeGreaterThan(0);
    l.dispose();
    expect(port.events.count).toBe(0);
    expect(parent.querySelector('.fxidian-messages-wrap')).toBeNull();
  });

  it('shows the jump button text', () => {
    list();
    expect(parent.querySelector('.fxidian-jump')?.textContent).toBe('↓ New messages');
  });
});
