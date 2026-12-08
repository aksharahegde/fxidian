import { beforeEach, describe, expect, it } from 'vitest';
import { LiveRegion } from '../../src/ui/live-region';
import { FakePort } from './fake-port';

let host: HTMLElement;
beforeEach(() => {
  document.body.empty();
  host = document.body.createDiv();
});

describe('live region', () => {
  it('is a polite status region updated by announce events', () => {
    const port = new FakePort();
    new LiveRegion(host, port);
    const el = host.querySelector('.fxidian-live') as HTMLElement;
    expect([el.getAttribute('role'), el.getAttribute('aria-live')]).toEqual(['status', 'polite']);
    port.events.emit({ type: 'announce', text: 'Assistant replied' });
    expect(el.textContent).toBe('Assistant replied');
  });
  it('dispose removes the listener and element', () => {
    const port = new FakePort();
    const region = new LiveRegion(host, port);
    region.dispose();
    expect(port.events.count).toBe(0);
    expect(host.querySelector('.fxidian-live')).toBeNull();
  });
});
