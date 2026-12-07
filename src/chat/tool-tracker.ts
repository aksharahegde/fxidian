import type { ToolName } from '../tools/names';

interface Call {
  id: string;
  name: ToolName;
  bound: boolean;
}

export class ToolCallTracker {
  private calls: Call[] = [];

  start(callId: string, name: ToolName): void {
    this.calls.push({ id: callId, name, bound: false });
  }

  bind(name: ToolName, callId: string | null): string | null {
    if (callId !== null) {
      const known = this.calls.find((c) => c.id === callId);
      if (known) {
        known.bound = true;
        return known.id;
      }
    }
    const next = this.calls.find((c) => c.name === name && !c.bound);
    if (!next) return null;
    next.bound = true;
    return next.id;
  }

  resolve(callId: string): void {
    this.calls = this.calls.filter((c) => c.id !== callId);
  }

  reset(): void {
    this.calls = [];
  }
}
