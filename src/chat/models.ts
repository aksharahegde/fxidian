import type { ModelInfo } from '../ollama/models';
import { missingModelHint, NO_TOOLS_HINT } from './banners';
import { checkConnection } from './connection';
import type { ControllerDeps } from './controller-deps';
import type { Banner, ChatViewEvent, ModelOption } from './events';
import type { SnapshotFields } from './snapshot';

export class ModelCoordinator {
  private infos: ModelInfo[] = [];
  private fallbackFrom: string | null = null;

  constructor(
    private readonly deps: ControllerDeps,
    private readonly snap: SnapshotFields,
    private readonly emit: (e: ChatViewEvent) => void,
  ) {}

  info(id: string): ModelInfo | undefined {
    return this.infos.find((m) => m.name === id);
  }

  setBanner(banner: Banner | null): void {
    if (this.snap.banner === null && banner === null) return;
    this.snap.banner = banner;
    this.emit({ type: 'banner', banner });
  }

  async select(id: string): Promise<void> {
    await this.deps.backend.setModel(id);
    this.fallbackFrom = null;
    this.publish(id);
  }

  async refresh(): Promise<void> {
    const { ollamaBaseUrl, defaultModel } = this.deps.settings();
    const result = await checkConnection(this.deps.client, this.deps.probeStreaming, ollamaBaseUrl);
    if (!result.ok) {
      this.setBanner(result.banner);
      this.setStatus('disabled');
      return;
    }
    this.infos = result.models;
    const names = result.models.map((m) => m.name);
    const previous = this.snap.selected;
    const selected = [previous, defaultModel].find((n) => n !== null && names.includes(n)) ?? names[0] ?? null;
    this.fallbackFrom = names.includes(defaultModel) || selected === previous ? null : defaultModel;
    if (selected !== null && selected !== previous && selected !== defaultModel) await this.deps.backend.setModel(selected);
    this.setBanner(null);
    this.setStatus('idle');
    this.publish(selected);
  }

  private publish(selected: string | null): void {
    const models: ModelOption[] = this.infos.map((m) => ({
      id: m.name,
      label: m.supportsTools ? m.name : `${m.name} (no tools)`,
      supportsTools: m.supportsTools,
    }));
    this.snap.models = models;
    this.snap.selected = selected;
    this.emit({ type: 'models', models, selected });
    const current = selected === null ? undefined : this.info(selected);
    let hint: string | null = null;
    if (this.fallbackFrom !== null && selected !== null) hint = missingModelHint(this.fallbackFrom, selected);
    else if (current && !current.supportsTools) hint = NO_TOOLS_HINT;
    this.snap.modelHint = hint;
    this.emit({ type: 'model-hint', text: hint });
  }

  private setStatus(status: 'idle' | 'disabled'): void {
    if (this.snap.status === 'generating') return;
    this.snap.status = status;
    this.emit({ type: 'status', status });
  }
}
