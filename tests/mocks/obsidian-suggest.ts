import { Modal } from './obsidian-modal';

export interface FuzzyMatch<T> {
  item: T;
  match: { score: number; matches: [number, number][] };
}

interface FakeChooser<T> {
  selectedItem: number;
  values: FuzzyMatch<T>[] | null;
  useSelectedItem(evt: KeyboardEvent): boolean;
}

export abstract class FuzzySuggestModal<T> extends Modal {
  inputEl: HTMLInputElement;
  resultContainerEl: HTMLElement;
  instructions: { command: string; purpose: string }[] = [];
  chooser: FakeChooser<T> = {
    selectedItem: 0,
    values: null,
    useSelectedItem: (evt) => {
      const picked = this.chooser.values?.[this.chooser.selectedItem];
      if (picked === undefined) return false;
      this.onChooseItem(picked.item, evt);
      this.close();
      return true;
    },
  };

  constructor(app: unknown) {
    super(app);
    this.inputEl = document.createElement('input');
    this.resultContainerEl = document.createElement('div');
    this.modalEl.append(this.inputEl, this.resultContainerEl);
    this.inputEl.addEventListener('input', () => {
      this.updateSuggestions();
    });
  }
  override open(): void {
    super.open();
    this.updateSuggestions();
  }
  setPlaceholder(text: string): void {
    this.inputEl.placeholder = text;
  }
  setInstructions(instructions: { command: string; purpose: string }[]): void {
    this.instructions = instructions;
  }
  abstract getItems(): T[];
  abstract getItemText(item: T): string;
  abstract onChooseItem(item: T, evt: MouseEvent | KeyboardEvent): void;
  renderSuggestion(match: FuzzyMatch<T>, el: HTMLElement): void {
    el.setText(this.getItemText(match.item));
  }
  updateSuggestions(): void {
    const query = this.inputEl.value.toLowerCase();
    const values = this.getItems()
      .filter((item) => this.getItemText(item).toLowerCase().includes(query))
      .map((item) => ({ item, match: { score: 0, matches: [] } }));
    this.chooser.values = values;
    this.chooser.selectedItem = 0;
    this.resultContainerEl.empty();
    for (const v of values) this.renderSuggestion(v, this.resultContainerEl.createDiv({ cls: 'suggestion-item' }));
  }
  choose(index: number): void {
    const item = this.getItems()[index];
    if (item === undefined) return;
    this.onChooseItem(item, new MouseEvent('click'));
    this.close();
  }
}
