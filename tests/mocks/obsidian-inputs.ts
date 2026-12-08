export class TextComponent {
  inputEl = document.createElement('input');
  private handler: ((v: string) => void) | null = null;

  constructor(parent: HTMLElement) {
    parent.appendChild(this.inputEl);
    this.inputEl.addEventListener('input', () => this.handler?.(this.inputEl.value));
  }
  getValue(): string {
    return this.inputEl.value;
  }
  setValue(v: string): this {
    this.inputEl.value = v;
    return this;
  }
  setPlaceholder(text: string): this {
    this.inputEl.placeholder = text;
    return this;
  }
  onChange(cb: (v: string) => void): this {
    this.handler = cb;
    return this;
  }
}

export class TextAreaComponent {
  inputEl = document.createElement('textarea');
  private handler: ((v: string) => void) | null = null;

  constructor(parent: HTMLElement) {
    parent.appendChild(this.inputEl);
    this.inputEl.addEventListener('input', () => this.handler?.(this.inputEl.value));
  }
  getValue(): string {
    return this.inputEl.value;
  }
  setValue(v: string): this {
    this.inputEl.value = v;
    return this;
  }
  setPlaceholder(text: string): this {
    this.inputEl.placeholder = text;
    return this;
  }
  onChange(cb: (v: string) => void): this {
    this.handler = cb;
    return this;
  }
}

export class SliderComponent {
  sliderEl = document.createElement('input');
  dynamicTooltip = false;
  private handler: ((v: number) => void) | null = null;

  constructor(parent: HTMLElement) {
    this.sliderEl.type = 'range';
    parent.appendChild(this.sliderEl);
    this.sliderEl.addEventListener('input', () => this.handler?.(Number(this.sliderEl.value)));
  }
  setLimits(min: number, max: number, step: number | 'any'): this {
    this.sliderEl.min = String(min);
    this.sliderEl.max = String(max);
    this.sliderEl.step = String(step);
    return this;
  }
  setDynamicTooltip(): this {
    this.dynamicTooltip = true;
    return this;
  }
  getValue(): number {
    return Number(this.sliderEl.value);
  }
  setValue(v: number): this {
    this.sliderEl.value = String(v);
    return this;
  }
  onChange(cb: (v: number) => void): this {
    this.handler = cb;
    return this;
  }
}

export abstract class AbstractInputSuggest<T> {
  value = '';
  closed = false;
  constructor(
    public app: unknown,
    public textInputEl: HTMLInputElement | HTMLDivElement,
  ) {}
  setValue(v: string): void {
    this.value = v;
    if (this.textInputEl instanceof HTMLInputElement) this.textInputEl.value = v;
  }
  close(): void {
    this.closed = true;
  }
  abstract getSuggestions(input: string): T[] | Promise<T[]>;
  abstract renderSuggestion(value: T, el: HTMLElement): void;
  abstract selectSuggestion(value: T, evt: MouseEvent | KeyboardEvent): void;
}
