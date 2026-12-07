import type { ToolName } from '../tools/names';

export type ToolOutcome = 'awaiting-approval' | 'applied' | 'rejected' | 'failed';

export interface ToolOutcomeEvent {
  callId: string | null;
  name: ToolName;
  outcome: ToolOutcome;
}

export interface ToolOutcomeReporter {
  report(e: ToolOutcomeEvent): void;
}

export class ApprovalChannel implements ToolOutcomeReporter {
  private listeners = new Set<(e: ToolOutcomeEvent) => void>();

  onReport(fn: (e: ToolOutcomeEvent) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  report(e: ToolOutcomeEvent): void {
    for (const fn of [...this.listeners]) {
      try {
        fn(e);
      } catch (err) {
        console.error('fxidian: outcome listener failed', err);
      }
    }
  }
}
