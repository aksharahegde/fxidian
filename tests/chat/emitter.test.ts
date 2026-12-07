import { afterEach, describe, expect, it, vi } from 'vitest';
import { Emitter } from '../../src/chat/emitter';
import type { ChatViewEvent } from '../../src/chat/events';

afterEach(() => vi.restoreAllMocks());

describe('Emitter', () => {
  it('on returns an unsubscribe that stops delivery', () => {
    const emitter = new Emitter<ChatViewEvent>();
    const fn = vi.fn();
    const off = emitter.on('announce', fn);
    emitter.emit({ type: 'announce', text: 'a' });
    off();
    emitter.emit({ type: 'announce', text: 'b' });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith({ type: 'announce', text: 'a' });
  });

  it('emit calls only listeners of the matching type', () => {
    const emitter = new Emitter<ChatViewEvent>();
    const announce = vi.fn();
    const banner = vi.fn();
    emitter.on('announce', announce);
    emitter.on('banner', banner);
    emitter.emit({ type: 'banner', banner: null });
    expect(banner).toHaveBeenCalledTimes(1);
    expect(announce).not.toHaveBeenCalled();
  });

  it('a throwing listener does not stop later listeners and is reported', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const emitter = new Emitter<ChatViewEvent>();
    const later = vi.fn();
    emitter.on('announce', () => {
      throw new Error('boom');
    });
    emitter.on('announce', later);
    emitter.emit({ type: 'announce', text: 'x' });
    expect(later).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('listener unsubscribing during emit does not skip others', () => {
    const emitter = new Emitter<ChatViewEvent>();
    const second = vi.fn();
    const off = emitter.on('announce', () => {
      off();
    });
    emitter.on('announce', second);
    emitter.emit({ type: 'announce', text: 'x' });
    expect(second).toHaveBeenCalledTimes(1);
  });
});
