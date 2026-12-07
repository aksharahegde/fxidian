import { OllamaCorsError } from '../ollama/errors';
import type { OllamaClient } from '../ollama/client';
import type { ModelInfo } from '../ollama/models';
import { corsBanner, noModelsBanner, unreachableBanner } from './banners';
import type { Banner } from './events';

export type ConnectionResult = { ok: true; models: ModelInfo[] } | { ok: false; banner: Banner };

export async function checkConnection(
  client: Pick<OllamaClient, 'listModels'>,
  probe: () => Promise<void>,
  baseUrl: string,
): Promise<ConnectionResult> {
  let models: ModelInfo[];
  try {
    models = await client.listModels();
  } catch {
    return { ok: false, banner: unreachableBanner(baseUrl) };
  }
  try {
    await probe();
  } catch (err) {
    return { ok: false, banner: err instanceof OllamaCorsError ? corsBanner() : unreachableBanner(baseUrl) };
  }
  if (models.length === 0) return { ok: false, banner: noModelsBanner() };
  return { ok: true, models };
}
