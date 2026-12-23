import { Notice, type Plugin } from 'obsidian';
import { SessionApprover } from './approval/approver';
import { ApprovalChannel } from './approval/channel';
import { createModalPrompt } from './approval/diff-modal';
import { DEFAULT_INSTRUCTIONS } from './backend/instructions';
import { LibfxBackend } from './backend/libfx-backend';
import { FX_CORE_WASM } from './backend/wasm-asset';
import { ChatController } from './chat/controller';
import { checkConnection } from './chat/connection';
import { NoteAttachmentTracker, resolvePrompt } from './context';
import { VaultChatStore } from './history/store';
import { OllamaClient } from './ollama/client';
import type { ModelInfo } from './ollama/models';
import type { PluginData } from './plugin-data';
import { connectionLabel, type SettingsHost } from './settings-tab';
import { buildTools } from './tools';
import { TurnRef } from './tools/turn';

export interface Runtime {
  controller: ChatController;
  store: VaultChatStore;
  settingsHost: SettingsHost;
}

export function buildRuntime(plugin: Plugin, data: PluginData): Runtime {
  const { app, manifest } = plugin;
  const settings = (): PluginData['settings'] => data.settings;
  const dir = manifest.dir ?? '';
  const client = new OllamaClient(() => settings().ollamaBaseUrl);
  const store = new VaultChatStore(app, settings, dir);
  const channel = new ApprovalChannel();
  const approver = new SessionApprover(
    createModalPrompt(app),
    () => settings().autoApply,
    (req) => { channel.report({ callId: req.callId, name: req.tool, outcome: 'awaiting-approval' }); },
  );
  const tracker = new NoteAttachmentTracker();
  const turn = new TurnRef();
  const lookup: { modelInfo: (id: string) => ModelInfo | undefined } = { modelInfo: () => undefined };
  const backend = new LibfxBackend({
    wasm: FX_CORE_WASM,
    settings,
    baseInstructions: () => settings().instructionsOverride.trim() || DEFAULT_INSTRUCTIONS,
    tools: () => buildTools({ app, approver, settings, turn, reporter: channel }),
    turn,
    resolvePrompt: (text, ctx, contextTokens) => resolvePrompt(app, text, ctx, contextTokens, tracker),
    modelInfo: (id) => lookup.modelInfo(id),
    loadedContext: (model) => client.loadedContext(model),
    onRequest: (body) => { tracker.observeRequest(body); },
    onSessionReset: () => { tracker.reset(); },
  });
  const controller = new ChatController({
    backend, client, store, channel, approver, settings,
    probeStreaming: () => client.probeStreamingFetch(),
    lastChatId: { get: () => data.lastChatId, set: (id) => data.setLastChatId(id) },
    notify: (msg) => new Notice(msg),
    now: () => new Date(),
    newId: () => crypto.randomUUID(),
  });
  lookup.modelInfo = controller.modelInfo;
  return { controller, store, settingsHost: buildSettingsHost(data, controller) };
}

function buildSettingsHost(data: PluginData, controller: ChatController): SettingsHost {
  return {
    settings: () => data.settings,
    save: (patch) => data.update(patch),
    modelNames: () => controller.snapshot().models.map((m) => m.id),
    testConnection: async (baseUrl) => {
      const probe = new OllamaClient(() => baseUrl);
      return connectionLabel(await checkConnection(probe, () => probe.probeStreamingFetch(), baseUrl));
    },
  };
}

