import type { App } from 'obsidian';
import type { Approver } from '../approval/approver';
import type { ToolOutcomeReporter } from '../approval/channel';
import type { FxidianSettings } from '../settings';
import type { ToolName } from './names';
import type { TurnRef } from './turn';

export interface FxHostToolLike<I = unknown> {
  name: ToolName;
  description: string;
  inputSchema: Record<string, unknown>;
  idempotent?: boolean;
  writes?: boolean;
  execute(input: I, context: { signal: AbortSignal; executionId: string }): Promise<unknown>;
}

export interface ToolDeps {
  app: App;
  approver: Approver;
  settings: () => FxidianSettings;
  turn: TurnRef;
  reporter: ToolOutcomeReporter;
}
