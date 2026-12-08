import { describe, expect, it, vi } from 'vitest';
import { createFakeApp } from './mocks/obsidian';
import { FxidianSettingTab, connectionLabel, type SettingsHost } from '../src/settings-tab';
import { parseSettings, type FxidianSettings } from '../src/settings';
import type { App, Plugin } from 'obsidian';

function setup(over: Partial<SettingsHost> = {}, initial: Partial<FxidianSettings> = {}) {
  const current = parseSettings(initial);
  const save = vi.fn((patch: Partial<FxidianSettings>) => {
    Object.assign(current, patch);
    return Promise.resolve();
  });
  const host: SettingsHost = {
    settings: () => current,
    save,
    modelNames: () => ['qwen3:8b', 'llama3'],
    testConnection: () => Promise.resolve('Connected · 3 models'),
    ...over,
  };
  const app: App = createFakeApp({});
  const tab = new FxidianSettingTab(app, Object.create(null) as Plugin, host);
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  tab.display();
  const root = tab.containerEl;
  const row = (name: string): HTMLElement => {
    const el = [...root.querySelectorAll<HTMLElement>('.setting-item')].find(
      (e) => e.querySelector('.setting-item-name')?.textContent === name,
    );
    if (!el) throw new Error('no row ' + name);
    return el;
  };
  const input = (name: string): HTMLInputElement => row(name).querySelector('input, textarea') as HTMLInputElement;
  const type = (el: HTMLInputElement, v: string, evt: 'input' | 'blur'): void => {
    el.value = v;
    el.dispatchEvent(new Event(evt));
  };
  return { tab, root, row, input, type, save, current };
}

describe('FxidianSettingTab', () => {
  it('renders four headings', () => {
    const { root } = setup();
    const names = [...root.querySelectorAll('.setting-item-heading .setting-item-name')].map((e) => e.textContent);
    expect(names).toEqual(['Connection', 'Model', 'Behavior', 'Files']);
  });

  it('rejects invalid URL with error copy and does not save', () => {
    const { row, input, type, save } = setup();
    type(input('Ollama base URL'), 'not a url', 'blur');
    const desc = row('Ollama base URL').querySelector('.setting-item-description') as HTMLElement;
    expect(desc.textContent).toBe('Enter a valid http(s) URL.');
    expect(desc.classList.contains('fxidian-setting-error')).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  it('rejects ftp URL', () => {
    const { input, type, save } = setup();
    type(input('Ollama base URL'), 'ftp://x', 'blur');
    expect(save).not.toHaveBeenCalled();
  });

  it('saves valid URL normalized and clears error', () => {
    const { row, input, type, save } = setup();
    type(input('Ollama base URL'), 'nope', 'blur');
    type(input('Ollama base URL'), 'http://localhost:11434/', 'blur');
    expect(save).toHaveBeenCalledWith({ ollamaBaseUrl: 'http://localhost:11434' });
    const desc = row('Ollama base URL').querySelector('.setting-item-description') as HTMLElement;
    expect(desc.classList.contains('fxidian-setting-error')).toBe(false);
  });

  it('shows Connected · 3 models after Test connection', async () => {
    const { row } = setup();
    row('Test connection').querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(row('Test connection').textContent).toContain('Connected · 3 models');
    });
  });

  it('shows rejection message inline', async () => {
    const { row } = setup({ testConnection: () => Promise.reject(new Error('boom')) });
    row('Test connection').querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(row('Test connection').textContent).toContain('boom');
    });
  });

  it('model dropdown lists discovered models and saves choice', () => {
    const { row, save } = setup();
    const select = row('Default model').querySelector('select') as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(['', 'qwen3:8b', 'llama3']);
    expect(select.value).toBe('');
    select.value = 'llama3';
    select.dispatchEvent(new Event('change'));
    expect(save).toHaveBeenCalledWith({ defaultModel: 'llama3' });
  });

  it('model dropdown keeps a saved model missing from the list', () => {
    const { row } = setup({}, { defaultModel: 'gone:1b' });
    const select = row('Default model').querySelector('select') as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(['', 'gone:1b', 'qwen3:8b', 'llama3']);
    expect(select.value).toBe('gone:1b');
  });

  it('model falls back to text when no models', () => {
    const { row, input, type, save } = setup({ modelNames: () => [] });
    expect(row('Default model').querySelector('select')).toBeNull();
    type(input('Default model'), 'mistral', 'input');
    expect(save).toHaveBeenCalledWith({ defaultModel: 'mistral' });
  });

  it('temperature slider is 0 to 2 step 0.1 and saves', () => {
    const { row, save } = setup();
    const slider = row('Temperature').querySelector('input') as HTMLInputElement;
    expect([slider.min, slider.max, slider.step]).toEqual(['0', '2', '0.1']);
    slider.value = '1.2';
    slider.dispatchEvent(new Event('input'));
    expect(save).toHaveBeenCalledWith({ temperature: 1.2 });
  });

  it('thinking dropdown offers show, hide, off and saves', () => {
    const { row, save } = setup();
    const select = row('Thinking').querySelector('select') as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(['show', 'hide', 'off']);
    expect(select.value).toBe('show');
    select.value = 'off';
    select.dispatchEvent(new Event('change'));
    expect(save).toHaveBeenCalledWith({ thinking: 'off' });
  });

  it('num_ctx rejects abc and -1, blank saves null, number saves', () => {
    const { row, input, type, save } = setup({}, { numCtx: 4096 });
    const field = input('Context length');
    type(field, 'abc', 'blur');
    type(field, '-1', 'blur');
    expect(save).not.toHaveBeenCalled();
    expect(row('Context length').querySelector('.fxidian-setting-error')).not.toBeNull();
    type(field, '', 'blur');
    expect(save).toHaveBeenLastCalledWith({ numCtx: null });
    type(field, '8192', 'blur');
    expect(save).toHaveBeenLastCalledWith({ numCtx: 8192 });
    expect(row('Context length').textContent).toContain('OLLAMA_CONTEXT_LENGTH');
  });

  it('auto-apply description warns about no diff and toggle saves', () => {
    const { row, save } = setup();
    expect(row('Auto-apply edits').textContent).toContain('without a diff');
    const toggle = row('Auto-apply edits').querySelector('.setting-item-control > div') as HTMLElement;
    toggle.click();
    expect(save).toHaveBeenCalledWith({ autoApply: true });
  });

  it('instructions counter counts UTF-8 bytes and over-limit is not saved', () => {
    const { row, input, type, save } = setup();
    const area = input('Instructions override');
    type(area, 'é', 'input');
    expect(row('Instructions override').textContent).toContain('2 / 65536 bytes');
    expect(save).toHaveBeenLastCalledWith({ instructionsOverride: 'é' });
    save.mockClear();
    type(area, 'a'.repeat(65537), 'input');
    expect(row('Instructions override').textContent).toContain('65537 / 65536 bytes');
    expect(row('Instructions override').querySelector('.fxidian-setting-error')).not.toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it('folders normalize on blur and reject blank', () => {
    const { row, input, type, save } = setup();
    type(input('Chat folder'), ' a\\b/ ', 'blur');
    expect(save).toHaveBeenLastCalledWith({ chatFolder: 'a/b' });
    save.mockClear();
    type(input('Brainstorm folder'), '  ', 'blur');
    expect(save).not.toHaveBeenCalled();
    expect(row('Brainstorm folder').querySelector('.fxidian-setting-error')).not.toBeNull();
  });

  it('rejects folders in .obsidian and a brainstorm folder inside the chat folder', () => {
    const { row, input, type, save } = setup();
    type(input('Chat folder'), '.obsidian/chats', 'blur');
    expect(row('Chat folder').textContent).toContain('Enter a folder inside the vault, outside .obsidian.');
    expect(save).not.toHaveBeenCalled();
    type(input('Brainstorm folder'), 'fxidian-chats/ideas', 'blur');
    expect(row('Brainstorm folder').textContent).toContain('Brainstorm folder must differ from the chat folder.');
    expect(save).not.toHaveBeenCalled();
  });

  it('autosave toggle saves', () => {
    const { row, save } = setup();
    (row('Autosave chats').querySelector('.setting-item-control > div') as HTMLElement).click();
    expect(save).toHaveBeenCalledWith({ autosave: false });
  });
});

describe('connectionLabel', () => {
  it('formats ok and failure', () => {
    expect(connectionLabel({ ok: true, models: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] as never })).toBe('Connected · 3 models');
    expect(connectionLabel({ ok: true, models: [{ name: 'a' }] as never })).toBe('Connected · 1 model');
    expect(connectionLabel({ ok: false, banner: { kind: 'error', message: 'nope', actions: [] } })).toBe('nope');
  });
});
