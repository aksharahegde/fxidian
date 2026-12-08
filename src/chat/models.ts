import type { ModelInfo } from '../ollama/models';
import { OllamaCorsError, OllamaUnreachableError } from '../ollama/errors';
import { corsBanner, missingModelHint, modelSwitchBanner, NO_TOOLS_HINT, unreachableBanner } from './banners';
import { checkConnection } from './connection';
import type { ControllerDeps } from './controller-deps';
import type { Banner, ChatViewEvent, ModelOption } from './events';
import type { SnapshotFields } from './snapshot';

export class ModelCoordinator {
  private infos: ModelInfo[] = [];
  private fallbackFrom: string | null = null;
  private userPicked = false;
  private down = false;
  private backendModel: string;

  constructor(
    private readonly deps: ControllerDeps,
    private readonly snap: SnapshotFields,
    private readonly emit: (e: ChatViewEvent) => void,
  ) {
    this.backendModel = deps.settings().defaultModel;
  }

  info(id: string): ModelInfo | undefined {
    return this.infos.find((m) => m.name === id);
  }

  setBanner(banner: Banner | null): void {
    if (this.snap.banner === null && banner === null) return;
    this.snap.banner = banner;
    this.emit({ type: 'banner', banner });
  }

  reportTurnError(err: unknown): void {
    if (err instanceof OllamaCorsError) this.setBanner(corsBanner());
    else if (err instanceof OllamaUnreachableError) this.setBanner(unreachableBanner(this.deps.settings().ollamaBaseUrl));
    else return;
    this.down = true;
  }

  settle(): void {
    if (this.down) this.apply('disabled', this.snap.banner?.message);
    else this.apply('idle');
  }

  async restore(model: string): Promise<void> {
    const { selected } = this.snap;
    if (model === '' || this.infos.length === 0) return;
    if (this.info(model)) {
      const synced = await this.syncBackend(model);
      if (synced) this.fallbackFrom = null;
      this.publish(synced ? model : selected);
      return;
    }
    if (selected === null || selected === model) return;
    this.snap.modelHint = missingModelHint(model, selected);
    this.emit({ type: 'model-hint', text: this.snap.modelHint });
  }

  async select(id: string): Promise<void> {
    if (!(await this.syncBackend(id))) {
      this.publish(this.snap.selected);
      return;
    }
    this.userPicked = true;
    this.fallbackFrom = null;
    this.publish(id);
  }

  private async syncBackend(id: string): Promise<boolean> {
    if (id === this.backendModel) return true;
    try {
      await this.deps.backend.setModel(id);
      this.backendModel = id;
      return true;
    } catch (err) {
      this.setBanner(modelSwitchBanner(err instanceof Error ? err.message : String(err)));
      return false;
    }
  }

  async refresh(): Promise<void> {
    const { ollamaBaseUrl, defaultModel } = this.deps.settings();
    const result = await checkConnection(this.deps.client, this.deps.probeStreaming, ollamaBaseUrl);
    if (!result.ok) {
      this.down = true;
      this.setBanner(result.banner);
      this.setStatus('disabled', result.banner.message);
      return;
    }
    this.down = false;
    this.infos = result.models;
    const names = result.models.map((m) => m.name);
    const previous = this.snap.selected;
    const selected = [previous, defaultModel].find((n) => n !== null && names.includes(n)) ?? names[0] ?? null;
    if (previous !== null && !names.includes(previous)) this.userPicked = false;
    this.setBanner(null);
    this.setStatus('idle');
    let shown = selected;
    if (selected !== null && !(await this.syncBackend(selected))) {
      shown = names.includes(this.backendModel) ? this.backendModel : previous;
    }
    this.fallbackFrom = !names.includes(defaultModel) && !this.userPicked ? defaultModel : null;
    this.publish(shown);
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

  private setStatus(status: 'idle' | 'disabled', reason?: string): void {
    if (this.snap.status !== 'generating') this.apply(status, reason);
  }

  private apply(status: 'idle' | 'disabled', reason?: string): void {
    this.snap.status = status;
    this.emit({ type: 'status', status, reason });
  }
}
