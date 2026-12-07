export class Component {
  private cleanups: (() => void)[] = [];
  private children: Component[] = [];
  private loaded = false;

  load(): void {
    if (this.loaded) return;
    this.loaded = true;
    this.onload();
    for (const c of this.children) c.load();
  }
  onload(): void {}
  unload(): void {
    for (const c of this.children) c.unload();
    this.children = [];
    const fns = this.cleanups;
    this.cleanups = [];
    for (const fn of fns) fn();
    this.loaded = false;
    this.onunload();
  }
  onunload(): void {}
  addChild<T extends Component>(child: T): T {
    this.children.push(child);
    if (this.loaded) child.load();
    return child;
  }
  removeChild<T extends Component>(child: T): T {
    this.children = this.children.filter((c) => c !== child);
    child.unload();
    return child;
  }
  register(cb: () => void): void {
    this.cleanups.push(cb);
  }
  registerEvent(ref: { off: () => void }): void {
    this.cleanups.push(() => {
      ref.off();
    });
  }
  registerDomEvent<K extends keyof HTMLElementEventMap>(
    el: HTMLElement | Document | Window,
    type: K,
    cb: (ev: HTMLElementEventMap[K]) => void,
  ): void {
    const handler = cb as EventListener;
    el.addEventListener(type, handler);
    this.cleanups.push(() => {
      el.removeEventListener(type, handler);
    });
  }
}

export function setIcon(el: HTMLElement, name: string): void {
  el.setAttribute('data-icon', name);
}

export function setTooltip(el: HTMLElement, text: string): void {
  el.setAttribute('aria-label', text);
  el.setAttribute('data-tooltip', text);
}

export const MarkdownRenderer = {
  render(...[, md, el]: [unknown, string, HTMLElement, string, Component]): Promise<void> {
    const div = document.createElement('div');
    div.className = 'markdown-rendered';
    div.textContent = md;
    el.appendChild(div);
    return Promise.resolve();
  },
};

export const Keymap = {
  isModEvent(ev: { metaKey?: boolean; ctrlKey?: boolean }): boolean {
    return Boolean(ev.metaKey || ev.ctrlKey);
  },
};

type Handler = (...args: unknown[]) => void;
export interface EventRef {
  off: () => void;
}

export class Events {
  private handlers = new Map<string, Set<Handler>>();

  on(name: string, cb: Handler): EventRef {
    const set = this.handlers.get(name) ?? new Set<Handler>();
    set.add(cb);
    this.handlers.set(name, set);
    return { off: () => set.delete(cb) };
  }
  off(name: string, cb: Handler): void {
    this.handlers.get(name)?.delete(cb);
  }
  trigger(name: string, ...args: unknown[]): void {
    for (const cb of [...(this.handlers.get(name) ?? [])]) cb(...args);
  }
}
