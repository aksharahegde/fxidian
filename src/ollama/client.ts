import { requestUrl } from 'obsidian';
import type { z } from 'zod';
import { OllamaCorsError, OllamaResponseError, OllamaUnreachableError } from './errors';
import { contextFromModelInfo, fromTagEntry, toModelInfo, type ModelInfo } from './models';
import { ShowResponseSchema, TagsResponseSchema } from './schemas';

export class OllamaClient {
  constructor(
    private readonly baseUrl: () => string,
    private readonly request: typeof requestUrl = requestUrl,
    private readonly streamFetch: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  async probeStreamingFetch(): Promise<void> {
    let res: Response;
    try {
      res = await this.streamFetch(this.baseUrl().replace(/\/+$/, '') + '/api/tags');
    } catch (err) {
      if (err instanceof TypeError) throw new OllamaCorsError();
      throw new OllamaUnreachableError(err instanceof Error ? err.message : undefined);
    }
    if (!res.ok) throw new OllamaUnreachableError(`Ollama returned HTTP ${String(res.status)}`);
  }

  async listModels(): Promise<ModelInfo[]> {
    const tags = await this.call('/api/tags', 'GET', TagsResponseSchema);
    const resolved = await Promise.all(
      tags.models.map(async (entry) => {
        if (entry.capabilities) return fromTagEntry(entry);
        try {
          const show = await this.call('/api/show', 'POST', ShowResponseSchema, { model: entry.name });
          return toModelInfo(entry.name, show.capabilities ?? [], contextFromModelInfo(show.model_info));
        } catch {
          return { name: entry.name, contextLength: null, supportsTools: false, supportsThinking: false };
        }
      }),
    );
    return resolved
      .filter((m): m is ModelInfo => m !== null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async call<T extends z.ZodType>(
    path: string,
    method: 'GET' | 'POST',
    schema: T,
    body?: unknown,
  ): Promise<z.infer<T>> {
    let json: unknown;
    let status: number;
    try {
      const res = await this.request({
        url: this.baseUrl().replace(/\/+$/, '') + path,
        method,
        contentType: body === undefined ? undefined : 'application/json',
        body: body === undefined ? undefined : JSON.stringify(body),
        throw: false,
      });
      status = res.status;
      json = res.json;
    } catch (err) {
      throw new OllamaUnreachableError(err instanceof Error ? err.message : undefined);
    }
    if (status < 200 || status >= 300) {
      throw new OllamaResponseError(`Ollama returned HTTP ${String(status)} for ${path}`);
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const where = issue ? issue.path.join('.') || '(root)' : '(root)';
      throw new OllamaResponseError(`Invalid Ollama response from ${path} at ${where}`);
    }
    return parsed.data;
  }
}
