export type PathResult = { ok: true; path: string } | { ok: false; error: string };

const toSegments = (value: string): string[] =>
  value
    .normalize('NFC')
    .trim()
    .replace(/\\/g, '/')
    .split('/')
    .filter((segment) => segment !== '' && segment !== '.');

const normalizeFolder = (folder: string): string => toSegments(folder).join('/').toLowerCase();

export function isInFolder(path: string, folder: string): boolean {
  const base = normalizeFolder(folder);
  if (!base) return false;
  const lower = path.normalize('NFC').toLowerCase();
  return lower === base || lower.startsWith(base + '/');
}

const fail = (error: string): PathResult => ({ ok: false, error });

export function checkNotePath(raw: string, chatFolder: string, configDir = '.obsidian'): PathResult {
  const slashed = raw.normalize('NFC').trim().replace(/\\/g, '/');
  const segments = toSegments(slashed);
  const path = segments.join('/');
  if (!path) return fail('Path must not be empty.');
  if (slashed.startsWith('/') || segments.some((segment) => segment.includes(':'))) {
    return fail('Use a vault-relative path.');
  }
  if (segments.includes('..')) return fail('Path must not contain "..".');
  if (segments.some((segment) => /[. ]$/.test(segment))) {
    return fail('Path segments must not end with a dot or space.');
  }
  if (isInFolder(path, '.obsidian') || isInFolder(path, configDir)) {
    return fail('The .obsidian folder is off limits.');
  }
  if (isInFolder(path, chatFolder)) return fail('Chat history files are off limits.');
  if (segments.some((segment) => segment.startsWith('.'))) {
    return fail('Hidden files and folders are off limits.');
  }
  if (!path.toLowerCase().endsWith('.md')) return fail('Only .md notes are supported.');
  return { ok: true, path };
}
