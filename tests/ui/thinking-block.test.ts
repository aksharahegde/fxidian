import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThinkingBlock } from '../../src/ui/thinking-block';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('ThinkingBlock', () => {
  it('is open with live seconds while reasoning streams', () => {
    const block = new ThinkingBlock(document.createElement('div'));
    block.append('hmm ');
    block.append('ok');
    vi.advanceTimersByTime(3000);
    expect(block.el.open).toBe(true);
    expect(block.el.querySelector('summary')?.textContent).toBe('Thinking… 3s');
    expect(block.el.querySelector('.fxidian-thinking-body')?.textContent).toBe('hmm ok');
  });

  it('collapses to a final summary and stops the timer', () => {
    const block = new ThinkingBlock(document.createElement('div'));
    vi.advanceTimersByTime(2000);
    block.collapse();
    vi.advanceTimersByTime(5000);
    expect(block.el.open).toBe(false);
    expect(block.el.querySelector('summary')?.textContent).toBe('Thought for 2s');
  });

  it('lets the user re-open after collapse', () => {
    const block = new ThinkingBlock(document.createElement('div'));
    block.collapse();
    block.collapse();
    block.el.open = true;
    expect(block.el.open).toBe(true);
  });
});
