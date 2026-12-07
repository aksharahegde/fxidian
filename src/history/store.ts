import { TFile, type App } from 'obsidian';
import { chatFileName } from './filenames';
import { parseChat, serializeChat } from './format';
import { Sidecars } from './sidecars';
import type { ChatStore, ChatSummary, StoredChat } from './types';
import type { SessionSeed } from '../backend/types';
import type { FxidianSettings } from '../settings';

export class VaultChatStore implements ChatStore {
  private readonly sidecars: Sidecars;
  private readonly known = new Map<string, string>();

  constructor(
    private readonly app: App,
    private readonly settings: () => FxidianSettings,
    pluginDir: string,
  ) {
    this.sidecars = new Sidecars(app.vault.adapter, pluginDir);
  }

  private frontmatter(file: TFile): Record<string, unknown> | undefined {
    return this.app.metadataCache.getFileCache(file)?.frontmatter;
  }

  private idOf(file: TFile): string | undefined {
    const id = this.frontmatter(file)?.id;
    if (typeof id === 'string') return id;
    return typeof id === 'number' ? String(id) : undefined;
  }

  private chatFiles(): TFile[] {
    const prefix = this.settings().chatFolder + '/';
    const files = this.app.vault.getMarkdownFiles().filter((f) => this.frontmatter(f)?.fxidian === 'chat');
    const inFolder = (f: TFile): number => (f.path.startsWith(prefix) ? 0 : 1);
    return files.sort((a, b) => inFolder(a) - inFolder(b));
  }

  private findFile(id: string): TFile | null {
    const hinted = this.known.get(id);
    const file = hinted === undefined ? null : this.app.vault.getFileByPath(hinted);
    if (file !== null) {
      const fm = this.frontmatter(file);
      if (fm === undefined || this.idOf(file) === id) return file;
    }
    this.known.delete(id);
    const found = this.chatFiles().find((f) => this.idOf(f) === id) ?? null;
    if (found !== null) this.known.set(id, found.path);
    return found;
  }

  async list(): Promise<ChatSummary[]> {
    const out: ChatSummary[] = [];
    for (const file of this.chatFiles()) {
      try {
        const parsed = parseChat(await this.app.vault.cachedRead(file));
        out.push(
          parsed.ok
            ? { id: parsed.chat.id, title: parsed.chat.title, model: parsed.chat.model, updated: parsed.chat.updated, path: file.path, readable: true }
            : this.broken(file),
        );
      } catch {
        out.push(this.broken(file));
      }
    }
    return out.sort((a, b) => b.updated.getTime() - a.updated.getTime());
  }

  private broken(file: TFile): ChatSummary {
    return {
      id: this.idOf(file) ?? file.path,
      title: file.basename,
      model: '',
      updated: new Date(file.stat.mtime),
      path: file.path,
      readable: false,
    };
  }

  async load(id: string): Promise<StoredChat> {
    const file = this.findFile(id);
    if (file === null) throw new Error(`Chat not found: ${id}`);
    const parsed = parseChat(await this.app.vault.read(file));
    if (!parsed.ok) throw new Error(`Chat unreadable: ${parsed.error}`);
    return parsed.chat;
  }

  async save(chat: StoredChat): Promise<void> {
    const file = this.findFile(chat.id);
    if (file !== null) {
      await this.app.vault.process(file, () => serializeChat(chat));
      return;
    }
    const created = await this.app.vault.create(await this.freePath(chat), serializeChat(chat));
    this.known.set(chat.id, created.path);
  }

  private async freePath(chat: StoredChat): Promise<string> {
    const folder = this.settings().chatFolder;
    if (this.app.vault.getAbstractFileByPath(folder) === null) await this.app.vault.createFolder(folder);
    const name = chatFileName(chat.created, chat.title);
    const stem = name.slice(0, -'.md'.length);
    let path = `${folder}/${name}`;
    for (let n = 2; this.app.vault.getAbstractFileByPath(path) !== null; n++) path = `${folder}/${stem}-${String(n)}.md`;
    return path;
  }

  async remove(id: string): Promise<void> {
    const file = this.findFile(id) ?? this.chatFiles().find((f) => f.path === id) ?? null;
    if (file !== null) await this.app.fileManager.trashFile(file);
    this.known.delete(id);
    await this.sidecars.remove(id);
  }

  async writeCheckpoint(id: string, bytes: Uint8Array): Promise<void> {
    await this.sidecars.write(id, bytes);
  }

  async seedFor(id: string): Promise<SessionSeed> {
    const chat = await this.load(id);
    const mtime = await this.sidecars.mtime(id);
    const bytes = mtime !== null && mtime >= chat.updated.getTime() ? await this.sidecars.read(id) : null;
    return bytes === null
      ? { kind: 'transcript', messages: chat.messages }
      : { kind: 'checkpoint', bytes, fallback: chat.messages };
  }

  /** Call only after workspace.onLayoutReady and metadataCache "resolved"; an incomplete cache would delete live sidecars. */
  async pruneOrphans(): Promise<number> {
    const live = new Set<string>();
    for (const file of this.chatFiles()) {
      const id = this.idOf(file);
      if (id !== undefined) live.add(id);
    }
    const orphans = (await this.sidecars.ids()).filter((id) => !live.has(id));
    for (const id of orphans) await this.sidecars.remove(id);
    return orphans.length;
  }
}
