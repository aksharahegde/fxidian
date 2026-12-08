import { beforeEach, describe, expect, it, vi } from 'vitest';
import { corsBanner, unreachableBanner } from '../../src/chat/banners';
import { BannerView } from '../../src/ui/banner';
import { noticeLog } from '../mocks/obsidian';
import { FakePort } from './fake-port';

let host: HTMLElement;
const writeText = vi.fn(() => Promise.resolve());
beforeEach(() => {
  document.body.empty();
  host = document.body.createDiv();
  writeText.mockClear();
  noticeLog.length = 0;
  vi.stubGlobal('navigator', { clipboard: { writeText } });
});
const el = (): HTMLElement => host.querySelector('.fxidian-banner') as HTMLElement;
const byText = (text: string): HTMLButtonElement =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === text) as HTMLButtonElement;

describe('banner', () => {
  it('is hidden without a banner and follows banner events', () => {
    const port = new FakePort();
    new BannerView(host, port, () => undefined);
    expect(el().hidden).toBe(true);
    port.events.emit({ type: 'banner', banner: unreachableBanner('http://localhost:11434') });
    expect(el().hidden).toBe(false);
    expect(el().textContent).toContain("Can't reach Ollama at http://localhost:11434.");
    expect(el().classList.contains('is-error')).toBe(true);
    port.events.emit({ type: 'banner', banner: null });
    expect(el().hidden).toBe(true);
  });
  it('shows the CORS code with Copy, hint, and Retry', async () => {
    const port = new FakePort({ banner: corsBanner() });
    new BannerView(host, port, () => undefined);
    expect(el().querySelector('code')?.textContent).toBe('OLLAMA_ORIGINS=app://obsidian.md');
    expect(el().textContent).toContain('Restart Ollama after setting it.');
    (el().querySelector('[aria-label="Copy"]') as HTMLButtonElement).click();
    expect(writeText).toHaveBeenCalledWith('OLLAMA_ORIGINS=app://obsidian.md');
    await Promise.resolve();
    await Promise.resolve();
    expect(noticeLog).toEqual(['Copied']);
    byText('Retry').click();
    expect(port.refreshModels).toHaveBeenCalledOnce();
    expect(byText('Open settings')).toBeUndefined();
  });
  it('disables Retry until refreshModels settles', async () => {
    let done: () => void = () => undefined;
    const port = new FakePort({ banner: unreachableBanner('u') });
    port.refreshModels.mockReturnValue(new Promise<void>((r) => (done = r)));
    new BannerView(host, port, () => undefined);
    const retry = byText('Retry');
    retry.click();
    expect(retry.disabled).toBe(true);
    done();
    await vi.waitFor(() => {
      expect(retry.disabled).toBe(false);
    });
  });
  it('shows a Notice when copying fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    writeText.mockRejectedValueOnce(new Error('denied'));
    new BannerView(host, new FakePort({ banner: corsBanner() }), () => undefined);
    (el().querySelector('[aria-label="Copy"]') as HTMLButtonElement).click();
    await vi.waitFor(() => {
      expect(noticeLog).toEqual(["Couldn't copy to clipboard"]);
    });
    spy.mockRestore();
  });
  it('Open settings calls the callback', () => {
    const open = vi.fn();
    new BannerView(host, new FakePort({ banner: unreachableBanner('u') }), open);
    byText('Open settings').click();
    expect(open).toHaveBeenCalledOnce();
  });
  it('dispose removes the listener', () => {
    const port = new FakePort();
    const view = new BannerView(host, port, () => undefined);
    view.dispose();
    expect(port.events.count).toBe(0);
    expect(host.querySelector('.fxidian-banner')).toBeNull();
  });
});
