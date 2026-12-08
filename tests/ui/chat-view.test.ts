import { beforeEach, describe, expect, it } from 'vitest';
import type { WorkspaceLeaf } from 'obsidian';
import { WorkspaceLeaf as MockLeaf } from '../mocks/obsidian';
import { ChatView, VIEW_TYPE } from '../../src/ui/chat-view';
import { FakePort, textMessage } from './fake-port';

beforeEach(() => {
  document.body.empty();
});
const leaf = (): WorkspaceLeaf => {
  const l = new MockLeaf();
  l.app = { workspace: { on: () => ({}), offref: () => undefined } };
  return l as unknown as WorkspaceLeaf;
};

describe('ChatView', () => {
  it('exposes the view type and root class', async () => {
    const view = new ChatView(leaf(), new FakePort(), () => undefined, () => undefined);
    await view.onOpen();
    expect(view.getViewType()).toBe(VIEW_TYPE);
    expect(view.contentEl.classList.contains('fxidian-view')).toBe(true);
  });
  it('continues a generating message from the snapshot with later deltas', async () => {
    const port = new FakePort({ status: 'generating', messages: [textMessage('m1', 'assistant', 'Hel')] });
    const view = new ChatView(leaf(), port, () => undefined, () => undefined);
    await view.onOpen();
    const block = view.contentEl.querySelector('[data-message-id="m1"]') as HTMLElement;
    expect(block.querySelector('.fxidian-streaming')?.textContent).toBe('Hel');
    port.events.emit({ type: 'text-delta', messageId: 'm1', delta: 'lo' });
    expect(block.querySelector('.fxidian-streaming')?.textContent).toBe('Hello');
  });
  it('close does not stop the turn and leaves no listeners', async () => {
    const port = new FakePort({ status: 'generating' });
    const view = new ChatView(leaf(), port, () => undefined, () => undefined);
    await view.onOpen();
    expect(port.events.count).toBeGreaterThan(0);
    await view.onClose();
    expect(port.stop).not.toHaveBeenCalled();
    expect(port.events.count).toBe(0);
  });
  it('renders only the JSPI message when reason is jspi', async () => {
    const port = new FakePort({ status: 'disabled', reason: 'jspi' });
    const view = new ChatView(leaf(), port, () => undefined, () => undefined);
    await view.onOpen();
    expect(view.contentEl.textContent).toBe('fxidian needs a newer Obsidian (WebAssembly JSPI unavailable). Update Obsidian.');
    expect(view.contentEl.querySelector('button')).toBeNull();
    await view.onClose();
    expect(port.events.count).toBe(0);
  });
  it('does not show the JSPI message when disabled by an Ollama banner', async () => {
    const banner = { kind: 'error' as const, message: 'Ollama is not running', actions: [] };
    const view = new ChatView(leaf(), new FakePort({ status: 'disabled', banner }), () => undefined, () => undefined);
    await view.onOpen();
    expect(view.contentEl.textContent).not.toContain('JSPI');
    expect(view.contentEl.querySelector('.fxidian-header')).not.toBeNull();
  });
  it('switches to the JSPI screen on a later status event with reason jspi', async () => {
    const port = new FakePort();
    const view = new ChatView(leaf(), port, () => undefined, () => undefined);
    await view.onOpen();
    port.events.emit({ type: 'status', status: 'disabled', reason: 'jspi' });
    expect(view.contentEl.textContent).toContain('JSPI unavailable');
    expect(view.contentEl.querySelector('.fxidian-header')).toBeNull();
    await view.onClose();
    expect(port.events.count).toBe(0);
  });
  it('reopening disposes previous parts first', async () => {
    const port = new FakePort();
    const view = new ChatView(leaf(), port, () => undefined, () => undefined);
    await view.onOpen();
    const first = port.events.count;
    await view.onOpen();
    expect(port.events.count).toBe(first);
    expect(view.contentEl.querySelectorAll('.fxidian-header').length).toBe(1);
  });
});
