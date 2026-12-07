const SAFE_LANGS = new Set([
  'js', 'javascript', 'ts', 'typescript', 'jsx', 'tsx', 'json', 'yaml', 'yml', 'toml', 'ini', 'py', 'python',
  'rb', 'ruby', 'go', 'rust', 'rs', 'java', 'kotlin', 'swift', 'c', 'cpp', 'c++', 'cs', 'csharp', 'php', 'sh',
  'bash', 'zsh', 'shell', 'powershell', 'sql', 'html', 'css', 'scss', 'xml', 'md', 'markdown', 'diff', 'text',
  'txt', 'plaintext', 'latex', 'tex', 'r', 'lua', 'dart', 'scala', 'haskell', 'elixir', 'erlang', 'clojure',
  'dockerfile', 'makefile', 'graphql', 'regex',
]);

const FENCE = /^([ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)*)(`{3,}|~{3,})(.*)$/;
const QUERY_CODE = /(`+)([ \t\r\n]*)(\$?=)/g;
const REMOTE_IMAGE = /!\[((?:\\.|[^\]\\])*)\]\(\s*(?:<((?:https?:)?\/\/[^>\n]*)>|((?:https?:)?\/\/[^)\s]*))[^)]*\)/gi;
const REMOTE_DEFINITION = /^([ \t>]*)(\[(?!\^)[^\]\n]+\]:[ \t]*(?:\n[ \t>]*)?<?(?:https?:)?\/\/)/gim;
const RISKY_TAG = /<(\/?)(img|iframe|video|audio|source|embed|object|code|pre|style|link|picture|svg|math)\b/gi;
const BLOCKED_ELEMENTS = 'iframe,object,embed';
const MEDIA_ELEMENTS = 'img,video,audio,source';

function sanitizeInfo(info: string): string {
  const word = info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  if (word === '' || SAFE_LANGS.has(word)) return info;
  return 'text';
}

function sanitizeFenceLine(line: string): string {
  const m = FENCE.exec(line);
  if (!m) return line;
  const marks = m[2] ?? '';
  const info = m[3] ?? '';
  return `${m[1] ?? ''}${marks}${sanitizeInfo(info)}`;
}

export function sanitizeMarkdown(md: string): string {
  return md
    .split('\n')
    .map(sanitizeFenceLine)
    .join('\n')
    .replace(QUERY_CODE, '$1\u{200B}$2$3')
    .replace(REMOTE_IMAGE, (_whole, alt: string, angled: string | undefined, plain: string | undefined) =>
      angled === undefined ? `[${alt}](${plain ?? ''})` : `[${alt}](<${angled}>)`,
    )
    .replace(REMOTE_DEFINITION, '$1\\$2')
    .replace(RISKY_TAG, '&lt;$1$2');
}

function isSafeUrl(url: string): boolean {
  const u = url.trim();
  if (/^(app:\/\/|data:|blob:)/i.test(u)) return true;
  return !/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(u);
}

function urlsOf(el: Element): string[] {
  const src = el.getAttribute('src');
  const srcset = el.getAttribute('srcset') ?? '';
  const fromSet = srcset.split(',').map((s) => s.trim().split(/\s+/)[0] ?? '').filter((s) => s !== '');
  return [...(src === null ? [] : [src]), ...fromSet];
}

const REMOTE_STYLE_URL = /url\(\s*['"]?\s*(?:https?:)?\/\//i;

export function neutralizeRemote(el: HTMLElement): void {
  for (const node of Array.from(el.querySelectorAll('[style]'))) {
    if (REMOTE_STYLE_URL.test(node.getAttribute('style') ?? '')) node.removeAttribute('style');
  }
  for (const node of Array.from(el.querySelectorAll('link'))) node.removeAttribute('href');
  for (const node of Array.from(el.querySelectorAll(BLOCKED_ELEMENTS))) node.remove();
  for (const node of Array.from(el.querySelectorAll(MEDIA_ELEMENTS))) {
    const bad = urlsOf(node).find((u) => !isSafeUrl(u));
    if (bad === undefined) continue;
    node.removeAttribute('src');
    node.removeAttribute('srcset');
    const span = document.createElement('span');
    span.className = 'fxidian-blocked-remote';
    span.textContent = bad;
    node.replaceWith(span);
  }
}
