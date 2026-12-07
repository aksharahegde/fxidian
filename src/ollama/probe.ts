import { requestUrl } from 'obsidian';
import { TagsResponseSchema } from './schemas';

export async function probeOllama(baseUrl: string, request: typeof requestUrl = requestUrl): Promise<boolean> {
  try {
    const res = await request({ url: baseUrl.replace(/\/+$/, '') + '/api/tags', method: 'GET', throw: false });
    return res.status >= 200 && res.status < 300 && TagsResponseSchema.safeParse(res.json).success;
  } catch {
    return false;
  }
}
