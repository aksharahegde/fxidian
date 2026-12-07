import { describe, expect, it } from 'vitest';
import { createFakeApp } from '../mocks/obsidian';
import { AutoApprover } from '../../src/approval/approver';
import { ApprovalChannel } from '../../src/approval/channel';
import { parseSettings } from '../../src/settings';
import { TOOL_NAMES } from '../../src/tools/names';
import { buildTools } from '../../src/tools';
import { TurnRef } from '../../src/tools/turn';

describe('buildTools', () => {
  it('returns the five tools in order with object schemas', async () => {
    const tools = buildTools({
      app: createFakeApp({}),
      approver: new AutoApprover(),
      settings: () => parseSettings({}),
      turn: new TurnRef(),
      reporter: new ApprovalChannel(),
    });
    expect(tools.map((t) => t.name)).toEqual([...TOOL_NAMES]);
    for (const tool of tools) expect(tool.inputSchema.type).toBe('object');
    expect(await new AutoApprover().confirm()).toEqual({ approved: true, autoApplyRest: false });
  });
});
