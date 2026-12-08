export class Store {
  text = new Map<string, string>();
  bin = new Map<string, ArrayBuffer>();
  mtime = new Map<string, number>();
  folders = new Set<string>();
  set(path: string, content: string): void {
    this.text.set(path, content);
    this.mtime.set(path, Date.now());
  }
}

export class FakeAdapter {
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

