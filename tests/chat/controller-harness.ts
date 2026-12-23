import { SessionApprover } from '../../src/approval/approver';
import { ApprovalChannel } from '../../src/approval/channel';
import { ChatController } from '../../src/chat/controller';
import type { ChatViewEvent } from '../../src/chat/events';
import { parseSettings } from '../../src/settings';
import type { OllamaClient } from '../../src/ollama/client';
import { FakeStore } from './fake-store';
import { FakeBackend, type Step } from './fake-backend';

export interface HarnessOverrides {
  client?: Pick<OllamaClient, 'listModels'> & Partial<Pick<OllamaClient, 'loadedContext'>>;
  probeStreaming?: () => Promise<void>;
  settings?: Record<string, unknown>;
  store?: FakeStore;
  lastChatId?: string | null;
}

export function makeController(script: Step[], over: HarnessOverrides = {}) {
  const backend = new FakeBackend(script);
  const channel = new ApprovalChannel();
  const cfg = parseSettings({ defaultModel: 'qwen3:8b', ...over.settings });
  let n = 0;
  const notices: string[] = [];
  const lastIds: Array<string | null> = [];
  const store = over.store ?? new FakeStore();
  const approver = new SessionApprover(() => Promise.resolve({ approved: true, autoApplyRest: false }), () => false, () => undefined);
  const controller = new ChatController({
    backend,
    client: (over.client ?? { listModels: () => Promise.resolve([]) }) as unknown as OllamaClient,
    store,
    channel,
    approver,
    settings: () => cfg,
    probeStreaming: over.probeStreaming ?? (() => Promise.resolve()),
    lastChatId: { get: () => over.lastChatId ?? null, set: (id) => { lastIds.push(id); return Promise.resolve(); } },
    notify: (m) => { notices.push(m); },
    now: () => new Date(0),
    newId: () => `id${String(++n)}`,
  });
  const seen: ChatViewEvent[] = [];
  for (const type of ['status', 'message-added', 'text-delta', 'tool', 'turn-ended', 'announce', 'chat-loaded', 'selection', 'models', 'model-hint', 'banner'] as const) {
    controller.events.on(type, (e) => seen.push(e));
  }
  return { controller, backend, channel, seen, cfg, store, notices, lastIds, approver };
}
