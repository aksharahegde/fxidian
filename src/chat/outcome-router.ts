import type { ToolOutcome } from '../approval/channel';
import type { ChatViewEvent } from './events';
import type { MessageState } from './message-state';
import { ToolCallTracker } from './tool-tracker';

export class OutcomeRouter {
  readonly tracker = new ToolCallTracker();
  readonly outcomes = new Map<string, ToolOutcome>();

  constructor(
    private readonly state: MessageState,
    private readonly emit: (e: ChatViewEvent) => void,
  ) {}

  reset(): void {
    this.tracker.reset();
    this.outcomes.clear();
  }

  handle(callId: string | null, name: Parameters<ToolCallTracker['bind']>[0], outcome: ToolOutcome): void {
    const id = this.tracker.bind(name, callId);
    if (id === null) return;
    this.outcomes.set(id, outcome);
    const found = this.state.findTool(id);
    if (!found) return;
    const status = outcome === 'failed' ? 'error' : outcome;
    this.emit({ type: 'tool', messageId: found.messageId, tool: { ...found.tool, status } });
  }
}
