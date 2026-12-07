import { describe, expect, it } from 'vitest';
import { renderTranscript, seedLimits } from '../../src/history/seed';
import type { StoredMessage } from '../../src/history/types';

const bytes = (s: string): number => new TextEncoder().encode(s).length;

function msg(role: 'user' | 'assistant', text: string, extra: Partial<StoredMessage> = {}): StoredMessage {
  return { role, time: new Date(0), text, tools: [], ...extra };
}

const big = { maxBytes: 1_000_000, maxTokens: 1_000_000 };

describe('renderTranscript', () => {
  it('renders messages in order with header and no omission line', () => {
    const out = renderTranscript(
      [msg('user', 'hi'), msg('assistant', 'hello'), msg('user', 'bye')],
      big,
    );
    expect(out).toBe(
      'Previous conversation (most recent last):\n\nUser: hi\n\nAssistant: hello\n\nUser: bye',
    );
  });

  it('renders selections and tool callouts', () => {
    const out = renderTranscript(
      [
        msg('user', 'fix', { selection: { notePath: 'a.md', text: 'sel' } }),
        msg('assistant', 'ok', {
          tools: [
            { callId: '1', name: 'edit_note', target: 'a.md', outcome: 'applied' },
            { callId: '2', name: 'get_active_note', outcome: 'done' },
          ],
        }),
      ],
      big,
    );
    expect(out).toContain('User (selection from a.md): sel\nUser: fix');
    expect(out).toContain('Assistant: ok\n[tool edit_note a.md: applied]\n[tool get_active_note: done]');
  });

  it('drops oldest messages to fit maxBytes', () => {
    const messages = Array.from({ length: 200 }, (_, i) =>
      msg(i % 2 === 0 ? 'user' : 'assistant', `${String(i)}:${'x'.repeat(1024)}`),
    );
    const out = renderTranscript(messages, { maxBytes: 20000, maxTokens: 1_000_000 });
    expect(bytes(out)).toBeLessThanOrEqual(20000);
    expect(out).toContain('(Earlier messages omitted.)');
    expect(out).toContain('199:');
    expect(out).not.toContain('User: 0:');
    expect(out.endsWith('x'.repeat(1024))).toBe(true);
  });

  it('caps by tokens', () => {
    const messages = Array.from({ length: 20 }, (_, i) => msg('user', `${String(i)}${'y'.repeat(98)}`));
    const out = renderTranscript(messages, { maxBytes: 1_000_000, maxTokens: 100 });
    expect(out.length).toBeLessThanOrEqual(400);
    expect(out).toContain('(Earlier messages omitted.)');
  });

  it('measures multi-byte text in bytes', () => {
    const text = '\xe9'.repeat(10);
    const out = renderTranscript([msg('user', text)], big);
    expect(bytes(out) - bytes(renderTranscript([msg('user', '')], big))).toBe(20);
    const tight = renderTranscript([msg('user', text)], { maxBytes: 60, maxTokens: 1000 });
    expect(tight).toContain('(Earlier messages omitted.)');
    expect(tight).not.toContain(text);
  });
});

describe('seedLimits', () => {
  it('computes limits from context and other instructions', () => {
    expect(seedLimits(4096, 1000)).toEqual({ maxBytes: 65536 - 1000 - 256, maxTokens: 2048 });
    expect(seedLimits(null, 0)).toEqual({ maxBytes: 65280, maxTokens: 4096 });
  });
});
