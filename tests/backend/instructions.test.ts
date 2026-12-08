import { describe, expect, it } from 'vitest';
import { DEFAULT_INSTRUCTIONS } from '../../src/backend/instructions';
import { TOOL_NAMES } from '../../src/tools/names';

describe('DEFAULT_INSTRUCTIONS', () => {
  it('is short, names real tools and avoids em-dashes', () => {
    expect(new TextEncoder().encode(DEFAULT_INSTRUCTIONS).length).toBeLessThan(1024);
    for (const name of ['edit_note', 'create_note']) {
      expect(DEFAULT_INSTRUCTIONS).toContain(name);
      expect(TOOL_NAMES).toContain(name);
    }
    expect(DEFAULT_INSTRUCTIONS).not.toContain(String.fromCharCode(0x2014));
  });
});
