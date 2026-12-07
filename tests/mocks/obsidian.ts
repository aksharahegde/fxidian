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
export const parseYaml = (s: string): unknown => parse(s) as unknown;
export const stringifyYaml = (o: unknown): string => stringify(o);

export { createFakeApp, TFile, TFolder } from './fake-app';

