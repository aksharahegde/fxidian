import { parse } from 'yaml';
import type { App } from 'obsidian';
import { FakeAdapter, Store } from './fake-adapter';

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

class FakeVault {
  configDir = '.obsidian';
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
  getAllLoadedFiles(): (TFile | TFolder)[] {
    return [...this.s.folders].map((p) => new TFolder(p));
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
  rename(f: TFile, to: string): Promise<void> {
    const text = this.s.text.get(f.path);
    if (text === undefined) return Promise.reject(new Error('ENOENT: ' + f.path));
    const m = this.s.mtime.get(f.path) ?? Date.now();
    this.s.text.delete(f.path);
    this.s.mtime.delete(f.path);
    this.s.text.set(to, text);
    this.s.mtime.set(to, m);
    return Promise.resolve();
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
  const opened: TFile[] = [];  const app = {
    vault,
    metadataCache: new FakeMetadataCache(s),
    fileManager: { trashFile: (f: TFile): Promise<void> => vault.adapter.remove(f.path) },
    workspace: {
      activeFile: null as TFile | null,
      openCalls: [] as { path: string; state: { active?: boolean } | undefined }[],
      getActiveFile(): TFile | null {
        return this.activeFile;
      },
      getLeaf: () => ({
        openFile: (f: TFile, state?: { active?: boolean }): Promise<void> => {
          if (state?.active !== false) app.workspace.activeFile = f;
          opened.push(f);
          app.workspace.openCalls.push({ path: f.path, state });
          return Promise.resolve();
        },
      }),
    },
  };
  return app as unknown as App;
}
