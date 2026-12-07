export class ButtonComponent {
  buttonEl = document.createElement('button');
  private handler: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    parent.appendChild(this.buttonEl);
    this.buttonEl.addEventListener('click', () => this.handler?.());
  }
  setButtonText(text: string): this {
    this.buttonEl.textContent = text;
    return this;
  }
  setCta(): this {
    this.buttonEl.classList.add('mod-cta');
    return this;
  }
  setWarning(): this {
    this.buttonEl.classList.add('mod-warning');
    return this;
  }
  setDisabled(disabled: boolean): this {
    this.buttonEl.disabled = disabled;
    return this;
  }
  setTooltip(text: string): this {
    this.buttonEl.setAttribute('aria-label', text);
    return this;
  }
  onClick(cb: () => void): this {
    this.handler = cb;
    return this;
  }
}

export class ToggleComponent {
  toggleEl = document.createElement('div');
  private value = false;
  private handler: ((v: boolean) => void) | null = null;

  constructor(parent: HTMLElement) {
    parent.appendChild(this.toggleEl);
    this.toggleEl.addEventListener('click', () => {
      this.set(!this.value);
    });
  }
  private set(v: boolean): void {
    this.value = v;
    this.toggleEl.classList.toggle('is-enabled', v);
    this.handler?.(v);
  }
  getValue(): boolean {
    return this.value;
  }
  setValue(v: boolean): this {
    this.value = v;
    this.toggleEl.classList.toggle('is-enabled', v);
    return this;
  }
  onChange(cb: (v: boolean) => void): this {
    this.handler = cb;
    return this;
  }
}

export class DropdownComponent {
  selectEl = document.createElement('select');
  private handler: ((v: string) => void) | null = null;

  constructor(parent: HTMLElement) {
    parent.appendChild(this.selectEl);
    this.selectEl.addEventListener('change', () => this.handler?.(this.selectEl.value));
  }
  addOption(value: string, display: string): this {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = display;
    this.selectEl.appendChild(opt);
    return this;
  }
  addOptions(options: Record<string, string>): this {
    for (const [v, t] of Object.entries(options)) this.addOption(v, t);
    return this;
  }
  getValue(): string {
    return this.selectEl.value;
  }
  setValue(v: string): this {
    this.selectEl.value = v;
    return this;
  }
  setDisabled(disabled: boolean): this {
    this.selectEl.disabled = disabled;
    return this;
  }
  onChange(cb: (v: string) => void): this {
    this.handler = cb;
    return this;
  }
}
