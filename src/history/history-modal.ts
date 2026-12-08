import { FuzzySuggestModal, Notice, moment } from 'obsidian';
import type { App, FuzzyMatch } from 'obsidian';
import { confirmDelete } from './confirm-modal';
import type { ChatStore, ChatSummary } from './types';

interface ChooserLike {
  selectedItem: number;
  values: { item: ChatSummary }[] | null;
}

function isChooser(value: unknown): value is ChooserLike {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  return typeof c.selectedItem === 'number' && (c.values === null || Array.isArray(c.values));
}

type MomentFn = (input: Date) => { format(pattern: string): string };
const formatUpdated = (date: Date): string => (moment as unknown as MomentFn)(date).format('MMM D, HH:mm');

const reason = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export class HistoryModal extends FuzzySuggestModal<ChatSummary> {
  private items: ChatSummary[] = [];

  constructor(
    app: App,
    private readonly store: ChatStore,
    private readonly onOpenChat: (id: string) => void,
    private readonly onOpenFile: (path: string) => void,
    private readonly onDeleted?: (id: string) => void,
  ) {
    super(app);
    this.modalEl.addClass('fxidian-history-modal');
    this.setPlaceholder('Search chats…');
    this.setInstructions([
      { command: '↵', purpose: 'open' },
      { command: 'shift ↵', purpose: 'open chat file' },
      { command: 'shift ⌫', purpose: 'delete' },
    ]);
    this.scope.register(['Shift'], 'Enter', () => {
      const item = this.selected();
      if (item === null) return true;
      this.onOpenFile(item.path);
      this.close();
      return false;
    });
    this.scope.register(['Shift'], 'Backspace', () => {
      const item = this.selected();
      if (item !== null) void this.deleteItem(item);
      return false;
    });
  }

  override onOpen(): void {
    void super.onOpen();
    void this.refresh();
  }

  getItems(): ChatSummary[] {
    return this.items;
  }

  getItemText(item: ChatSummary): string {
    return item.title;
  }

  override renderSuggestion(match: FuzzyMatch<ChatSummary>, el: HTMLElement): void {
    const { item } = match;
    el.empty();
    el.createDiv({ cls: 'fxidian-history-title', text: item.title });
    const meta = el.createDiv({ cls: 'fxidian-history-meta' });
    meta.createSpan({ text: `${formatUpdated(item.updated)} · ${item.model}` });
    if (!item.readable) {
      el.addClass('is-unreadable');
      meta.createSpan({ cls: 'fxidian-history-tag', text: 'unreadable' });
    }
  }

  override onChooseItem(item: ChatSummary): void {
    if (item.readable) this.onOpenChat(item.id);
    else this.onOpenFile(item.path);
  }

  private selected(): ChatSummary | null {
    const chooser: unknown = Reflect.get(this, 'chooser');
    if (!isChooser(chooser)) return null;
    return chooser.values?.[chooser.selectedItem]?.item ?? null;
  }

  private async refresh(): Promise<void> {
    try {
      const all = await this.store.list();
      this.items = [...all].sort((a, b) => b.updated.getTime() - a.updated.getTime());
    } catch (err) {
      this.items = [];
      new Notice(`Couldn't load chats: ${reason(err)}`);
    }
    this.inputEl.dispatchEvent(new Event('input'));
  }

  private async deleteItem(item: ChatSummary): Promise<void> {
    if (!(await confirmDelete(this.app, item.title))) return;
    try {
      await this.store.remove(item.id);
    } catch (err) {
      new Notice(`Couldn't delete chat: ${reason(err)}`);
      return;
    }
    this.onDeleted?.(item.id);
    await this.refresh();
  }
}
