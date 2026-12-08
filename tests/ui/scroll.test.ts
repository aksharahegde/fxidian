import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAutoScroll, shouldStick } from '../../src/ui/scroll';

function geometry(el: HTMLElement, scrollHeight: number, scrollTop: number, clientHeight: number): void {
  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true });
  el.scrollTop = scrollTop;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('shouldStick', () => {
  it('is true at distance 40 and false at 41', () => {
    const el = document.createElement('div');
    geometry(el, 1000, 560, 400);
    expect(shouldStick(el)).toBe(true);
    geometry(el, 1000, 559, 400);
    expect(shouldStick(el)).toBe(false);
  });
});

describe('createAutoScroll', () => {
  const setup = (): { el: HTMLElement; jump: HTMLElement; flush: () => void; scroll: ReturnType<typeof createAutoScroll> } => {
    const frames: (() => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const el = document.createElement('div');
    const jump = document.createElement('button');
    jump.hidden = true;
    geometry(el, 1000, 600, 400);
    const scroll = createAutoScroll(el, jump);
    return { el, jump, scroll, flush: () => {
        for (const f of frames.splice(0)) f();
      },
    };
  };

  it('sticks to the bottom once per frame while following', () => {
    const { el, jump, scroll, flush } = setup();
    geometry(el, 1200, 600, 400);
    scroll.notifyGrowth();
    scroll.notifyGrowth();
    flush();
    expect(el.scrollTop).toBe(1200);
    expect(jump.hidden).toBe(true);
  });

  it('shows the jump button when scrolled away and hides it on click', () => {
    const { el, jump, scroll, flush } = setup();
    geometry(el, 1000, 100, 400);
    el.dispatchEvent(new Event('scroll'));
    scroll.notifyGrowth();
    flush();
    expect(jump.hidden).toBe(false);
    expect(el.scrollTop).toBe(100);
    jump.click();
    expect(jump.hidden).toBe(true);
    expect(el.scrollTop).toBe(1000);
  });
});
