interface DomInfo {
  cls?: string | string[];
  text?: string;
  attr?: Record<string, string | number | boolean | null>;
  title?: string;
  href?: string;
  type?: string;
  value?: string;
  placeholder?: string;
  parent?: Node;
  prepend?: boolean;
}

function applyInfo(el: HTMLElement, info: DomInfo | string | undefined): void {
  if (info === undefined) return;
  const o: DomInfo = typeof info === 'string' ? { cls: info } : info;
  if (o.cls !== undefined) el.className = Array.isArray(o.cls) ? o.cls.join(' ') : o.cls;
  if (o.text !== undefined) el.textContent = o.text;
  if (o.title !== undefined) el.title = o.title;
  for (const [k, v] of Object.entries(o.attr ?? {})) if (v !== null) el.setAttribute(k, String(v));
  for (const k of ['href', 'type', 'value', 'placeholder'] as const) {
    const v = o[k];
    if (v !== undefined) el.setAttribute(k, v);
  }
}

function createEl(this: HTMLElement, tag: string, info?: DomInfo | string, cb?: (el: HTMLElement) => void): HTMLElement {
  const el = document.createElement(tag);
  applyInfo(el, info);
  if (typeof info === 'object' && info.prepend) this.prepend(el);
  else this.appendChild(el);
  cb?.(el);
  return el;
}

const helpers = {
  createEl,
  createDiv(this: HTMLElement, info?: DomInfo | string, cb?: (el: HTMLElement) => void): HTMLElement {
    return createEl.call(this, 'div', info, cb);
  },
  createSpan(this: HTMLElement, info?: DomInfo | string, cb?: (el: HTMLElement) => void): HTMLElement {
    return createEl.call(this, 'span', info, cb);
  },
  empty(this: HTMLElement): void {
    this.replaceChildren();
  },
  setText(this: HTMLElement, text: string): void {
    this.textContent = text;
  },
  addClass(this: HTMLElement, ...cls: string[]): void {
    this.classList.add(...cls);
  },
  removeClass(this: HTMLElement, ...cls: string[]): void {
    this.classList.remove(...cls);
  },
  toggleClass(this: HTMLElement, cls: string | string[], on: boolean): void {
    for (const c of Array.isArray(cls) ? cls : [cls]) this.classList.toggle(c, on);
  },
  setAttr(this: HTMLElement, name: string, value: string | number | boolean | null): void {
    if (value === null) this.removeAttribute(name);
    else this.setAttribute(name, String(value));
  },
};

if (typeof HTMLElement !== 'undefined') {
  for (const [name, fn] of Object.entries(helpers)) {
    Object.defineProperty(HTMLElement.prototype, name, { value: fn, configurable: true, writable: true });
  }
}
