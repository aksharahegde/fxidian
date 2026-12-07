import { vi } from 'vitest';
import { parse, stringify } from 'yaml';
import type { App } from 'obsidian';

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

const nameOf = (path: string): string => path.split('/').pop() ?? path;
export class TFile {
  name: string;
  basename: string;
  extension: string;
  stat = { ctime: 0, mtime: 0, size: 0 };
  constructor(public path: string) {
    this.name = nameOf(path);
    const dot = this.name.lastIndexOf('.');
    this.basename = dot < 0 ? this.name : this.name.slice(0, dot);
    this.extension = dot < 0 ? '' : this.name.slice(dot + 1);
  }
}
export class TFolder {
  name: string;
  children: (TFile | TFolder)[] = [];
  constructor(public path: string) {
    this.name = nameOf(path);
  }
}

class Store {
  text = new Map<string, string>();
  bin = new Map<string, ArrayBuffer>();
  mtime = new Map<string, number>();
  folders = new Set<string>();
  set(path: string, content: string): void {
    this.text.set(path, content);
    this.mtime.set(path, Date.now());
  }
}

class FakeAdapter {
  constructor(private s: Store) {}
  exists = (p: string): Promise<boolean> =>
    Promise.resolve(this.s.text.has(p) || this.s.bin.has(p) || this.s.folders.has(p));
  read = (p: string): Promise<string> => {
    const t = this.s.text.get(p);
    return t === undefined ? Promise.reject(new Error('ENOENT: ' + p)) : Promise.resolve(t);
  };
  write = (p: string, d: string): Promise<void> => {
    this.s.set(p, d);
    return Promise.resolve();
  };
  readBinary = (p: string): Promise<ArrayBuffer> => {
    const b = this.s.bin.get(p);
    return b === undefined ? Promise.reject(new Error('ENOENT: ' + p)) : Promise.resolve(b);
  };
  writeBinary = (p: string, d: ArrayBuffer): Promise<void> => {
    this.s.bin.set(p, d);
    this.s.mtime.set(p, Date.now());
    return Promise.resolve();
  };
  stat = (p: string): Promise<{ mtime: number; ctime: number; size: number } | null> => {
    const m = this.s.mtime.get(p);
    return Promise.resolve(m === undefined ? null : { mtime: m, ctime: m, size: this.s.text.get(p)?.length ?? 0 });
  };
  list = (dir: string): Promise<{ files: string[]; folders: string[] }> => {
    const prefix = dir === '' ? '' : dir + '/';
    const files = [...this.s.text.keys(), ...this.s.bin.keys()].filter(
      (k) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/'),
    );
    return Promise.resolve({ files, folders: [] });
  };
  remove = (p: string): Promise<void> => {
    this.s.text.delete(p);
    this.s.bin.delete(p);
    return Promise.resolve();
  };
  mkdir = (p: string): Promise<void> => {
    this.s.folders.add(p);
    return Promise.resolve();
  };
}

class FakeVault {
  adapter: FakeAdapter;
  constructor(private s: Store) {
    this.adapter = new FakeAdapter(s);
  }
  getAbstractFileByPath(path: string): TFile | TFolder | null {
    if (this.s.text.has(path)) return this.getFileByPath(path);
    return this.s.folders.has(path) ? new TFolder(path) : null;
  }
  getFileByPath(path: string): TFile | null {
    const m = this.s.mtime.get(path);
    if (!this.s.text.has(path) || m === undefined) return null;
    const f = new TFile(path);
    f.stat = { ctime: m, mtime: m, size: this.s.text.get(path)?.length ?? 0 };
    return f;
  }
  getMarkdownFiles(): TFile[] {
    return [...this.s.text.keys()]
      .filter((p) => p.endsWith('.md'))
      .flatMap((p) => this.getFileByPath(p) ?? []);
  }
  read = (f: TFile): Promise<string> => this.adapter.read(f.path);
  cachedRead = (f: TFile): Promise<string> => this.adapter.read(f.path);
  create(path: string, data: string): Promise<TFile> {
    if (this.s.text.has(path)) return Promise.reject(new Error('File already exists.'));
    this.s.set(path, data);
    return Promise.resolve(this.getFileByPath(path) as TFile);
  }
  createFolder(path: string): Promise<TFolder> {
    this.s.folders.add(path);
    return Promise.resolve(new TFolder(path));
  }
  modify(f: TFile, data: string): Promise<void> {
    this.s.set(f.path, data);
    return Promise.resolve();
  }
  async process(f: TFile, fn: (data: string) => string): Promise<string> {
    const next = fn(await this.adapter.read(f.path));
    this.s.set(f.path, next);
    return next;
  }
}

class FakeMetadataCache {
  constructor(private s: Store) {}
  getFileCache(f: TFile): { frontmatter?: Record<string, unknown>; headings: { heading: string; level: number }[]; tags: { tag: string }[] } {
    const text = this.s.text.get(f.path) ?? '';
    const fm = /^---\n([\s\S]*?)\n---/.exec(text);
    const body = fm ? text.slice(fm[0].length) : text;
    const frontmatter = fm?.[1] === undefined ? undefined : (parse(fm[1]) as Record<string, unknown>);
    const headings = [...body.matchAll(/^(#{1,6})\s+(.+)$/gm)].map((m) => ({ level: (m[1] ?? '').length, heading: m[2] ?? '' }));
    const tags = [...body.matchAll(/(?:^|\s)(#[\w/-]+)/g)].map((m) => ({ tag: m[1] ?? '' }));
    return { ...(frontmatter ? { frontmatter } : {}), headings, tags };
  }
}

export function createFakeApp(files: Record<string, string>): App {
  const s = new Store();
  for (const [p, c] of Object.entries(files)) s.set(p, c);
  const vault = new FakeVault(s);
  const opened: TFile[] = [];
  const app = {
    vault,
    metadataCache: new FakeMetadataCache(s),
    fileManager: { trashFile: (f: TFile): Promise<void> => vault.adapter.remove(f.path) },
    workspace: {
      activeFile: null as TFile | null,
      getActiveFile(): TFile | null {
        return this.activeFile;
      },
      getLeaf: () => ({
        openFile: (f: TFile): Promise<void> => {
          app.workspace.activeFile = f;
          opened.push(f);
          return Promise.resolve();
        },
      }),
    },
  };
  return app as unknown as App;
}
