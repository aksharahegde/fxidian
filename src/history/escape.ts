const NEEDS_ESCAPE = /^\\*## (User|Assistant) · /;
const ESCAPED = /^\\+## (User|Assistant) · /;

export function escapeBody(s: string): string {
  return s
    .split('\n')
    .map((line) => (NEEDS_ESCAPE.test(line) ? `\\${line}` : line))
    .join('\n');
}

export function unescapeBody(s: string): string {
  return s
    .split('\n')
    .map((line) => (ESCAPED.test(line) ? line.slice(1) : line))
    .join('\n');
}
