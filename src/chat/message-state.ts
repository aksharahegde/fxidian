import type { ChatViewEvent, ToolPillState, UiMessage, UiPart } from './events';

export class MessageState {
  messages: UiMessage[] = [];

  add(m: UiMessage): void {
    this.messages.push(m);
  }

  removeFrom(id: string): void {
    const index = this.messages.findIndex((m) => m.id === id);
    if (index >= 0) this.messages.splice(index);
  }

  find(id: string): UiMessage | undefined {
    return this.messages.find((m) => m.id === id);
  }

  findTool(callId: string): { messageId: string; tool: ToolPillState } | undefined {
    for (const m of this.messages) {
      for (const p of m.parts) if (p.kind === 'tool' && p.tool.callId === callId) return { messageId: m.id, tool: p.tool };
    }
    return undefined;
  }

  apply(e: ChatViewEvent): void {
    switch (e.type) {
      case 'chat-loaded':
        this.messages = [...e.messages];
        return;
      case 'message-added':
        this.add(e.message);
        return;
      case 'text-delta':
        this.appendText(e.messageId, e.delta);
        return;
      case 'reasoning-delta': {
        const m = this.find(e.messageId);
        if (m) m.reasoning = (m.reasoning ?? '') + e.delta;
        return;
      }
      case 'tool':
        this.upsertTool(e.messageId, e.tool);
        return;
      case 'turn-ended': {
        const m = this.find(e.messageId);
        if (!m) return;
        m.outcome = e.outcome;
        if (e.error !== undefined) m.error = e.error;
        return;
      }
      default:
        return;
    }
  }

  private appendText(messageId: string, delta: string): void {
    const m = this.find(messageId);
    if (!m) return;
    const last: UiPart | undefined = m.parts[m.parts.length - 1];
    if (last?.kind === 'text') last.text += delta;
    else m.parts.push({ kind: 'text', text: delta });
  }

  private upsertTool(messageId: string, tool: ToolPillState): void {
    const m = this.find(messageId);
    if (!m) return;
    const existing = m.parts.find((p) => p.kind === 'tool' && p.tool.callId === tool.callId);
    if (existing && existing.kind === 'tool') existing.tool = { ...existing.tool, ...tool };
    else m.parts.push({ kind: 'tool', tool });
  }
}
