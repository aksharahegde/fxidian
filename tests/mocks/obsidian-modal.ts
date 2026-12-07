export class Scope {
  private bindings: { mods: string[]; key: string | null; fn: (ev: KeyboardEvent) => unknown }[] = [];

  register(mods: string[], key: string | null, fn: (ev: KeyboardEvent) => unknown): void {
    this.bindings.push({ mods, key, fn });
  }
  trigger(key: string): void {
    for (const b of this.bindings) {
      if (b.key === key) b.fn(new KeyboardEvent('keydown', { key }));
    }
  }
}

export class Modal {
  scope = new Scope();
  modalEl: HTMLElement;
  titleEl: HTMLElement;
  contentEl: HTMLElement;
  isOpen = false;

  constructor(public app: unknown) {
    this.modalEl = document.createElement('div');
    this.titleEl = this.modalEl.createDiv({ cls: 'modal-title' });
    this.contentEl = this.modalEl.createDiv({ cls: 'modal-content' });
  }
  open(): void {
    this.isOpen = true;
    document.body.appendChild(this.modalEl);
    this.onOpen();
  }
  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.onClose();
    this.modalEl.remove();
  }
  onOpen(): void {}
  onClose(): void {}
}

export abstract class FuzzySuggestModal<T> extends Modal {
  inputEl: HTMLInputElement;

  constructor(app: unknown) {
    super(app);
    this.inputEl = document.createElement('input');
    this.modalEl.appendChild(this.inputEl);
  }
  setPlaceholder(text: string): void {
    this.inputEl.placeholder = text;
  }
  abstract getItems(): T[];
  abstract getItemText(item: T): string;
  abstract onChooseItem(item: T, evt: MouseEvent | KeyboardEvent): void;
  choose(index: number): void {
    const item = this.getItems()[index];
    if (item === undefined) return;
    this.onChooseItem(item, new MouseEvent('click'));
    this.close();
  }
}
