export class Scope {
  private bindings: { mods: string[]; key: string | null; fn: (ev: KeyboardEvent) => unknown }[] = [];

  register(mods: string[], key: string | null, fn: (ev: KeyboardEvent) => unknown): void {
    this.bindings.push({ mods, key, fn });
  }
  trigger(key: string, mods: string[] = []): unknown {
    let last: unknown;
    for (const b of this.bindings) {
      if (b.key !== key || b.mods.join() !== mods.join()) continue;
      last = b.fn(new KeyboardEvent('keydown', { key, shiftKey: mods.includes('Shift') }));
    }
    return last;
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
