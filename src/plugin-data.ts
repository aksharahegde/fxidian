import { parseSettings, type FxidianSettings } from './settings';

export interface DataStorage {
  loadData(): Promise<unknown>;
  saveData(data: unknown): Promise<void>;
}

const readLastChatId = (raw: unknown): string | null => {
  if (typeof raw !== 'object' || raw === null) return null;
  const id: unknown = Reflect.get(raw, 'lastChatId');
  return typeof id === 'string' ? id : null;
};

export class PluginData {
  settings: FxidianSettings = parseSettings(undefined);
  lastChatId: string | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly storage: DataStorage) {}

  async load(): Promise<void> {
    const raw = await this.storage.loadData();
    this.settings = { ...parseSettings(raw), lastChatId: null };
    this.lastChatId = readLastChatId(raw);
  }

  update(patch: Partial<FxidianSettings>): Promise<void> {
    this.settings = { ...parseSettings({ ...this.settings, ...patch }), lastChatId: null };
    return this.save();
  }

  setLastChatId(id: string | null): Promise<void> {
    this.lastChatId = id;
    return this.save();
  }

  private save(): Promise<void> {
    const run = this.queue.then(() => this.storage.saveData({ ...this.settings, lastChatId: this.lastChatId }));
    this.queue = run.catch(() => undefined);
    return run;
  }
}
