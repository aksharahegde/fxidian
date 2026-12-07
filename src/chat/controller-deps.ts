import type { SessionApprover } from '../approval/approver';
import type { ApprovalChannel } from '../approval/channel';
import type { ChatBackend } from '../backend/types';
import type { ChatStore } from '../history/types';
import type { OllamaClient } from '../ollama/client';
import type { FxidianSettings } from '../settings';

export interface ControllerDeps {
  backend: ChatBackend;
  client: OllamaClient;
  store: ChatStore;
  channel: ApprovalChannel;
  approver: SessionApprover;
  settings: () => FxidianSettings;
  probeStreaming: () => Promise<void>;
  lastChatId: { get(): string | null; set(id: string | null): Promise<void> };
  notify: (msg: string) => void;
  now: () => Date;
  newId: () => string;
}
