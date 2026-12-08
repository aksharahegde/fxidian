import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveRegion } from '../../src/ui/live-region';
import { FakePort } from './fake-port';

let host: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => setTimeout(fn, 0));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    clearTimeout(id);
  });
  document.body.empty();
  host = document.body.createDiv();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const region = (): HTMLElement => host.querySelector('.fxidian-live') as HTMLElement;

describe('live region', () => {
  it('is a polite status region updated by announce events', () => {
    const port = new FakePort();
    new LiveRegion(host, port);
    expect([region().getAttribute('role'), region().getAttribute('aria-live')]).toEqual(['status', 'polite']);
    port.events.emit({ type: 'announce', text: 'Assistant replied' });
    vi.runAllTimers();
    expect(region().textContent).toBe('Assistant replied');
  });
  it('re-announces identical text by clearing first', () => {
    const port = new FakePort();
    new LiveRegion(host, port);
    port.events.emit({ type: 'announce', text: 'Stopped' });
    vi.runAllTimers();
    port.events.emit({ type: 'announce', text: 'Stopped' });
    expect(region().textContent).toBe('');
    vi.runAllTimers();
    expect(region().textContent).toBe('Stopped');
  });
  it('dispose removes the listener, pending frame and element', () => {
    const port = new FakePort();
    const live = new LiveRegion(host, port);
    const el = region();
    port.events.emit({ type: 'announce', text: 'x' });
    live.dispose();
    vi.runAllTimers();
    expect(el.textContent).toBe('');
    expect(port.events.count).toBe(0);
    expect(host.querySelector('.fxidian-live')).toBeNull();
  });
});
