import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { App, Command, Editor, PluginManifest, TFile, WorkspaceLeaf } from 'obsidian';
import { WorkspaceLeaf as MockLeaf, createFakeApp, noticeLog } from './mocks/obsidian';
import { ChatView, VIEW_TYPE } from '../src/ui/chat-view';

const hoisted = vi.hoisted(() => ({ jspi: true, close: vi.fn(() => Promise.resolve()), constructed: 0 }));
vi.mock('../src/backend/libfx-backend', () => ({
  supportsJspi: () => hoisted.jspi,
  LibfxBackend: class {
    constructor() {
      hoisted.constructed += 1;
    }
    close = hoisted.close;
  },
}));

const { default: FxidianPlugin } = await import('../src/main');
const { activateView } = await import('../src/plugin-view');
const { PluginData } = await import('../src/plugin-data');
const { DisabledPort } = await import('../src/disabled-port');

interface FakeWorkspace {
  leaves: WorkspaceLeaf[];
  calls: string[];
  getLeavesOfType(type: string): WorkspaceLeaf[];
  getRightLeaf(split: boolean): WorkspaceLeaf;
  revealLeaf(leaf: WorkspaceLeaf): Promise<void>;
}

function makeWorkspace(view: ChatView | null): FakeWorkspace {
  const ws: FakeWorkspace = {
    leaves: [],
    calls: [],
    getLeavesOfType: () => ws.leaves,
    getRightLeaf: () => {
      const leaf = new MockLeaf() as unknown as WorkspaceLeaf;
      leaf.setViewState = (): Promise<void> => {
        ws.leaves.push(leaf);
        ws.calls.push('setViewState');
        return Promise.resolve();
      };
      Reflect.set(leaf, 'view', view);
      return leaf;
    },
    revealLeaf: () => {
      ws.calls.push('reveal');
      return Promise.resolve();
    },
  };
  return ws;
}

const appWith = (ws: FakeWorkspace): App => ({ workspace: ws }) as unknown as App;

beforeEach(() => {
  noticeLog.length = 0;
  hoisted.jspi = true;
  hoisted.constructed = 0;
  hoisted.close.mockClear();
});

describe('activateView', () => {
  it('reuses the existing leaf so only one is created', async () => {
    const ws = makeWorkspace(null);
    const app = appWith(ws);
    const first = await activateView(app);
    const second = await activateView(app);
    expect(second).toBe(first);
    expect(ws.leaves).toHaveLength(1);
  });

  it('focuses the composer after revealLeaf', async () => {
    const order: string[] = [];
    const view = Object.create(ChatView.prototype) as ChatView;
    view.focusComposer = () => {
      order.push('focus');
    };
    const ws = makeWorkspace(view);
    ws.revealLeaf = () => {
      order.push('reveal');
      return Promise.resolve();
    };
    await activateView(appWith(ws));
    expect(order).toEqual(['reveal', 'focus']);
  });
});

function makePlugin() {
  const app = createFakeApp({}) as unknown as { workspace: Record<string, unknown>; metadataCache: Record<string, unknown>; vault: { adapter: Record<string, unknown> } };
  Object.assign(app.workspace, {
    on: vi.fn(() => ({})),
    onLayoutReady: vi.fn(),
    getLeavesOfType: () => [],
    getRightLeaf: () => null,
  });
  Object.assign(app.metadataCache, { on: vi.fn(() => ({})) });
  app.vault.adapter.getResourcePath = (p: string): string => 'app://' + p;
  const plugin = new FxidianPlugin(app as unknown as App, { id: 'fxidian' } as PluginManifest);
  const commands: Command[] = [];
  const views: string[] = [];
  const hover = vi.fn();
  const settingTab = vi.fn();
  const ribbon = vi.fn();
  Object.assign(plugin, {
    app,
    addRibbonIcon: ribbon,
    addCommand: (c: Command) => commands.push(c),
    registerView: (t: string) => views.push(t),
    registerEvent: vi.fn(),
    registerHoverLinkSource: hover,
    addSettingTab: settingTab,
  });
  return { plugin, commands, views, app, hover, settingTab, ribbon };
}

describe('FxidianPlugin lifecycle', () => {
  it('JSPI false: notice, no backend or controller, disabled view registered', async () => {
    hoisted.jspi = false;
    const { plugin, views, commands } = makePlugin();
    await plugin.onload();
    expect(noticeLog).toEqual(['fxidian needs a newer Obsidian (WebAssembly JSPI unavailable). Update Obsidian.']);
    expect(hoisted.constructed).toBe(0);
    expect(views).toEqual([VIEW_TYPE]);
    expect(commands.map((c) => c.id)).toEqual(['open-chat']);
  });

  it('adds a ribbon icon with the fxidian logo', async () => {
    const { plugin, ribbon } = makePlugin();
    await plugin.onload();
    expect(ribbon).toHaveBeenCalledWith('fxidian', 'Open fxidian chat', expect.any(Function));
  });

  it('registers the six commands, hover source, and settings tab', async () => {
    const { plugin, commands, views, hover, settingTab } = makePlugin();
    await plugin.onload();
    expect(commands.map((c) => [c.id, c.name])).toEqual([
      ['open-chat', 'Open chat'],
      ['new-chat', 'New chat'],
      ['ask-about-selection', 'Ask about selection'],
      ['brainstorm-note', 'Brainstorm new note'],
      ['open-history', 'Open chat history'],
      ['open-chat-file', 'Open chat file'],
    ]);
    expect(views).toEqual([VIEW_TYPE]);
    expect(hover).toHaveBeenCalledWith('fxidian', { display: 'fxidian', defaultMod: true });
    expect(settingTab).toHaveBeenCalledOnce();
  });

  it('onunload disposes the controller once', async () => {
    const { plugin } = makePlugin();
    await plugin.onload();
    plugin.onunload();
    plugin.onunload();
    await Promise.resolve();
    expect(hoisted.close).toHaveBeenCalledTimes(1);
  });

  it('ask-about-selection with empty selection shows a notice and attaches nothing', async () => {
    const { plugin, commands } = makePlugin();
    await plugin.onload();
    const cmd = commands.find((c) => c.id === 'ask-about-selection');
    const editor = { getSelection: () => '  ' } as unknown as Editor;
    const controller = (plugin as unknown as { controller: { attachSelection(s: unknown): void } }).controller;
    const attach = vi.spyOn(controller, 'attachSelection');
    cmd?.editorCallback?.(editor, { file: null } as never);
    await Promise.resolve();
    expect(noticeLog).toEqual(['Select some text first.']);
    expect(attach).not.toHaveBeenCalled();
  });

  it('ask-about-selection attaches the selection for an eligible note', async () => {
    const { plugin, commands } = makePlugin();
    await plugin.onload();
    const controller = (plugin as unknown as { controller: { attachSelection(s: unknown): void } }).controller;
    const attach = vi.spyOn(controller, 'attachSelection');
    const file = { path: 'a.md', extension: 'md' } as unknown as TFile;
    commands.find((c) => c.id === 'ask-about-selection')?.editorCallback?.({ getSelection: () => 'hi' } as unknown as Editor, { file } as never);
    expect(attach).toHaveBeenCalledWith({ notePath: 'a.md', text: 'hi' });
  });
});

describe('open-chat-file', () => {
  it('activates the view first, then shows the notice when no chat is saved', async () => {
    const { plugin, commands, app } = makePlugin();
    await plugin.onload();
    const reveal = vi.fn(() => Promise.resolve());
    Object.assign(app.workspace, { getLeavesOfType: () => [new MockLeaf()], revealLeaf: reveal });
    commands.find((c) => c.id === 'open-chat-file')?.callback?.();
    await vi.waitFor(() => { expect(noticeLog).toEqual(['No saved chat yet.']); });
    expect(reveal).toHaveBeenCalledOnce();
  });
});

describe('PluginData', () => {
  it('keeps lastChatId apart from settings and serializes saves', async () => {
    const saved: unknown[] = [];
    const storage = {
      loadData: () => Promise.resolve({ autoApply: true, lastChatId: 'c1' }),
      saveData: (d: unknown) => {
        saved.push(d);
        return Promise.resolve();
      },
    };
    const data = new PluginData(storage);
    await data.load();
    expect(data.lastChatId).toBe('c1');
    expect(data.settings.lastChatId).toBeNull();
    await Promise.all([data.update({ temperature: 1 }), data.setLastChatId('c2')]);
    expect(saved.at(-1)).toMatchObject({ autoApply: true, temperature: 1, lastChatId: 'c2' });
  });
});

describe('DisabledPort', () => {
  it('reports the disabled jspi snapshot', () => {
    expect(new DisabledPort().snapshot()).toMatchObject({ status: 'disabled', reason: 'jspi', messages: [] });
  });
});
