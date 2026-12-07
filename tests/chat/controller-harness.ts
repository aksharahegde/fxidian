import { SessionApprover } from '../../src/approval/approver';
import { ApprovalChannel } from '../../src/approval/channel';
import { ChatController } from '../../src/chat/controller';
import type { ChatViewEvent } from '../../src/chat/events';
import { parseSettings } from '../../src/settings';
import type { OllamaClient } from '../../src/ollama/client';
import type { ChatStore } from '../../src/history/types';
import { FakeBackend, type Step } from './fake-backend';

export function makeController(script: Step[]) {
  const backend = new FakeBackend(script);
  const channel = new ApprovalChannel();
  let n = 0;
  const controller = new ChatController({
    backend,
    client: { listModels: () => Promise.resolve([]) } as unknown as OllamaClient,
    store: {} as ChatStore,
    channel,
    approver: new SessionApprover(() => Promise.resolve({ approved: true, autoApplyRest: false }), () => false, () => undefined),
    settings: () => parseSettings({ defaultModel: 'qwen3:8b' }),
    probeStreaming: () => Promise.resolve(),
    lastChatId: { get: () => null, set: () => Promise.resolve() },
    notify: () => undefined,
    now: () => new Date(0),
    newId: () => `id${String(++n)}`,
  });
  const seen: ChatViewEvent[] = [];
  for (const type of ['status', 'message-added', 'text-delta', 'tool', 'turn-ended', 'announce', 'selection'] as const) {
    controller.events.on(type, (e) => seen.push(e));
  }
  return { controller, backend, channel, seen };
}
