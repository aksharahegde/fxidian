export type PathResult = { ok: true; path: string } | { ok: false; error: string };

const toSegments = (value: string): string[] =>
  value
    .trim()
    .replace(/\\/g, '/')
    .split('/')
    .filter((segment) => segment !== '' && segment !== '.');

const normalizeFolder = (folder: string): string => toSegments(folder).join('/').toLowerCase();

export function isInFolder(path: string, folder: string): boolean {
  const base = normalizeFolder(folder);
  if (!base) return false;
  const lower = path.toLowerCase();
  return lower === base || lower.startsWith(base + '/');
}

export function checkNotePath(raw: string, chatFolder: string): PathResult {
  const slashed = raw.trim().replace(/\\/g, '/');
  const segments = toSegments(slashed);
  const path = segments.join('/');
  if (!path) return { ok: false, error: 'Path must not be empty.' };
  if (slashed.startsWith('/') || /^[a-zA-Z]:/.test(slashed)) {
    return { ok: false, error: 'Use a vault-relative path.' };
  }
  if (segments.includes('..')) {
    return { ok: false, error: 'Path must not contain "..".' };
  }
  if (isInFolder(path, '.obsidian')) {
    return { ok: false, error: 'The .obsidian folder is off limits.' };
  }
  if (isInFolder(path, chatFolder)) {
    return { ok: false, error: 'Chat history files are off limits.' };
  }
  if (!path.toLowerCase().endsWith('.md')) {
    return { ok: false, error: 'Only .md notes are supported.' };
  }
  return { ok: true, path };
}
