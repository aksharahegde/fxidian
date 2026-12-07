import type { DataAdapter } from 'obsidian';

const SAFE_ID = /^[A-Za-z0-9_-]+$/;
const SUFFIX = '.bin';

export class Sidecars {
  private readonly dir: string;

  constructor(
    private readonly adapter: DataAdapter,
    pluginDir: string,
  ) {
    this.dir = `${pluginDir}/checkpoints`;
  }

  private path(id: string): string {
    if (!SAFE_ID.test(id)) throw new Error(`Invalid chat id: ${id}`);
    return `${this.dir}/${id}${SUFFIX}`;
  }

  async write(id: string, bytes: Uint8Array): Promise<void> {
    const path = this.path(id);
    if (!(await this.adapter.exists(this.dir))) await this.adapter.mkdir(this.dir);
    await this.adapter.writeBinary(path, new Uint8Array(bytes).buffer);
  }

  async read(id: string): Promise<Uint8Array | null> {
    const path = this.path(id);
    if (!(await this.adapter.exists(path))) return null;
    return new Uint8Array(await this.adapter.readBinary(path));
  }

  async mtime(id: string): Promise<number | null> {
    const stat = await this.adapter.stat(this.path(id));
    return stat === null ? null : stat.mtime;
  }

  async remove(id: string): Promise<void> {
    if (!SAFE_ID.test(id)) return;
    const path = this.path(id);
    if (await this.adapter.exists(path)) await this.adapter.remove(path);
  }

  async ids(): Promise<string[]> {
    if (!(await this.adapter.exists(this.dir))) return [];
    const { files } = await this.adapter.list(this.dir);
    return files
      .map((f) => f.split('/').pop() ?? f)
      .filter((n) => n.endsWith(SUFFIX))
      .map((n) => n.slice(0, -SUFFIX.length))
      .filter((id) => SAFE_ID.test(id));
  }
}
