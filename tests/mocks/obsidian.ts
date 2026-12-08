import { vi } from 'vitest';
import { parse, stringify } from 'yaml';

export const noticeLog: string[] = [];
export class Notice {
  constructor(public message: string) {
    noticeLog.push(message);
  }
}
export class Plugin {
  app: unknown;
  manifest = { id: 'fxidian', dir: '.obsidian/plugins/fxidian' };
  private data: unknown = null;
  loadData(): Promise<unknown> {
    return Promise.resolve(this.data);
  }
  saveData(data: unknown): Promise<void> {
    this.data = data;
    return Promise.resolve();
  }
}
export const normalizePath = (p: string): string => p.replace(/[\\/]+/g, '/').replace(/^\/|\/$/g, '');
export const requestUrl = vi.fn();
export const addIcon = vi.fn();
export function getAllTags(cache: {
  frontmatter?: Record<string, unknown>;
  tags?: { tag: string }[];
}): string[] | null {
  const raw = cache.frontmatter?.tags;
  const fm = (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[\s,]+/) : [])
    .filter((t): t is string => typeof t === 'string' && t !== '')
    .map((t) => (t.startsWith('#') ? t : '#' + t));
  const all = [...fm, ...(cache.tags ?? []).map((t) => t.tag)];
  return all.length > 0 ? [...new Set(all)] : null;
}
export const parseYaml = (s: string): unknown => parse(s) as unknown;
export const stringifyYaml = (o: unknown): string => stringify(o);

export { createFakeApp, TFile, TFolder } from './fake-app';
export { Component, Events, Keymap, MarkdownRenderer, setIcon, setTooltip } from './obsidian-ui';
export type { EventRef } from './obsidian-ui';
export { Modal, Scope } from './obsidian-modal';
export { FuzzySuggestModal } from './obsidian-suggest';
export type { FuzzyMatch } from './obsidian-suggest';
export { default as moment } from 'moment';
export { ItemView, WorkspaceLeaf } from './obsidian-view';
export { ButtonComponent, DropdownComponent, ToggleComponent } from './obsidian-controls';
export { AbstractInputSuggest, SliderComponent, TextAreaComponent, TextComponent } from './obsidian-inputs';
export { PluginSettingTab, Setting } from './obsidian-setting';

